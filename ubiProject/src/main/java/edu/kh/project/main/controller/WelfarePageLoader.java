package edu.kh.project.main.controller;

import com.fasterxml.jackson.databind.JsonNode;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;

/** 요청이 겹치면 한 번만 조회하고, 모두 검증된 목록만 페이지 순서대로 내보낸다. */
final class WelfarePageLoader {
    static final int PAGE_SIZE = 100;
    private static final int MAX_PAGES = 1_000;
    private static final long DEADLINE_NANOS = TimeUnit.SECONDS.toNanos(15);

    @FunctionalInterface
    interface PageSource {
        JsonNode fetch(int page) throws IOException;
    }

    private final PageSource source;
    private FutureTask<List<JsonNode>> inFlight;

    WelfarePageLoader(PageSource source) {
        this.source = source;
    }

    List<JsonNode> load() throws InterruptedException, ExecutionException {
        FutureTask<List<JsonNode>> task;
        synchronized (this) {
            if (inFlight == null || inFlight.isDone()) {
                inFlight = new FutureTask<>(this::fetchAll);
            }
            task = inFlight;
        }

        // FutureTask.run은 첫 호출자만 실행하고 나머지 호출자는 같은 결과를 기다린다.
        task.run();
        try {
            return task.get();
        } finally {
            synchronized (this) {
                if (inFlight == task && task.isDone()) inFlight = null;
            }
        }
    }

    private List<JsonNode> fetchAll() throws Exception {
        long deadline = System.nanoTime() + DEADLINE_NANOS;
        ExecutorService pool = Executors.newFixedThreadPool(10);
        try {
            Future<JsonNode> first = pool.submit(() -> source.fetch(1));
            JsonNode root = first.get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
            int total = totalCount(root);
            List<JsonNode> items = new ArrayList<>(total);
            appendPage(items, root, 1, total);

            int pages = (total + PAGE_SIZE - 1) / PAGE_SIZE;
            List<Future<JsonNode>> pending = new ArrayList<>();
            for (int page = 2; page <= pages; page++) {
                int number = page;
                pending.add(pool.submit(() -> source.fetch(number)));
            }
            for (int i = 0; i < pending.size(); i++) {
                JsonNode page = pending.get(i).get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
                appendPage(items, page, i + 2, total);
            }
            return List.copyOf(items);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw e;
        } finally {
            pool.shutdownNow();
        }
    }

    private static int totalCount(JsonNode root) throws IOException {
        if (root == null || !root.isObject()) throw new IOException("잘못된 목록 응답");
        String count = root.path("totalCount").asText("").trim();
        if (!count.matches("[0-9]{1,9}")) throw new IOException("전체 건수 누락");
        int total = Integer.parseInt(count);
        if (total > PAGE_SIZE * MAX_PAGES) throw new IOException("전체 건수 초과");
        return total;
    }

    private static void appendPage(List<JsonNode> items, JsonNode root, int page, int total) throws IOException {
        if (totalCount(root) != total || (root.has("pageNo") && root.path("pageNo").asInt(-1) != page)) {
            throw new IOException("페이지 정보 불일치");
        }
        String code = root.path("resultCode").asText("00").trim();
        if (!code.matches("0+") && !(total == 0 && code.equals("03"))) {
            throw new IOException("복지로 오류 응답");
        }
        JsonNode rows = root.path("servList");
        if (total == 0 && (rows.isMissingNode() || rows.isNull() || rows.isTextual() && rows.asText().isBlank())) {
            return;
        }
        int expected = Math.min(PAGE_SIZE, total - items.size());
        int actual = rows.isArray() ? rows.size() : 1;
        if (actual != expected) throw new IOException("페이지 건수 불일치");
        // XML에 servList가 하나뿐이면 배열 대신 단일 객체가 된다.
        for (int i = 0; i < actual; i++) {
            JsonNode item = rows.isArray() ? rows.get(i) : rows;
            if (item.path("servId").asText("").isBlank() || item.path("servNm").asText("").isBlank()) {
                throw new IOException("서비스 식별 정보 누락");
            }
            items.add(item);
        }
    }
}
