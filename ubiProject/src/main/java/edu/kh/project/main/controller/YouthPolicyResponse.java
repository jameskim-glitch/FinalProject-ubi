package edu.kh.project.main.controller;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 온통청년의 두 가지 페이지 형식을 기존 result.totalCount 계약으로 통일한다. */
final class YouthPolicyResponse {
    private YouthPolicyResponse() {}

    static Map<String, Object> normalize(Map<?, ?> root, int page, int size) throws IOException {
        if (root == null || !(root.get("result") instanceof Map<?, ?> result)
                || !(result.get("youthPolicyList") instanceof List<?> rows)) throw invalid();
        if (root.containsKey("resultCode") && integer(root.get("resultCode")) != 200) throw invalid();

        // 실제 응답의 필드명이 pagging이다. 누락된 전체 건수를 0으로 대체하지 않는다.
        Map<?, ?> paging = Map.of();
        if (result.containsKey("pagging")) {
            if (!(result.get("pagging") instanceof Map<?, ?> metadata)) throw invalid();
            paging = metadata;
        }
        int total = integer(result.containsKey("totalCount") ? result.get("totalCount") : paging.get("totCount"));
        if (paging.containsKey("totCount") && integer(paging.get("totCount")) != total) throw invalid();
        for (Map<?, ?> fields : List.of(result, paging)) {
            if (fields.containsKey("pageNum") && integer(fields.get("pageNum")) != page) throw invalid();
            if (fields.containsKey("pageSize") && integer(fields.get("pageSize")) != size) throw invalid();
        }

        long offset = ((long) page - 1) * size;
        long expected = Math.max(0, Math.min(size, total - offset));
        if (rows.size() > expected || (rows.isEmpty() && expected > 0)) throw invalid();
        boolean partial = rows.size() < expected || Boolean.TRUE.equals(root.get("partial"))
                || Boolean.TRUE.equals(result.get("partial"));
        return Map.of("result", Map.of("totalCount", total, "pageNum", page, "pageSize", size,
                "partial", partial, "youthPolicyList", rows.stream().map(YouthPolicyResponse::preserveId).toList()));
    }

    // 숫자로 온 긴 정책번호도 JS의 정수 정밀도 한계 때문에 합쳐지지 않도록 한다.
    private static Object preserveId(Object row) {
        if (row instanceof Map<?, ?> fields && fields.get("plcyNo") instanceof Number id) {
            var copy = new LinkedHashMap<Object, Object>(fields);
            String value = id.toString();
            copy.put("plcyNo", value.matches("[0-9]+") ? value : null);
            return copy;
        }
        return row;
    }

    private static int integer(Object value) throws IOException {
        String text = String.valueOf(value).trim();
        if (!text.matches("[0-9]+")) throw invalid();
        try {
            return Integer.parseInt(text);
        } catch (NumberFormatException e) {
            throw invalid();
        }
    }

    private static IOException invalid() {
        return new IOException("청년 정책 페이지 응답 형식 오류");
    }
}
