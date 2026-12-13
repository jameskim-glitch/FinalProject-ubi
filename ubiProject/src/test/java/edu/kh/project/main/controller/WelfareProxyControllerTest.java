package edu.kh.project.main.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.dataformat.xml.XmlMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class WelfareProxyControllerTest {
    private static final XmlMapper XML = new XmlMapper();

    private static WelfareProxyController controller(WelfarePageLoader.PageSource source) {
        WelfareProxyController controller = new WelfareProxyController() {
            @Override
            JsonNode readWelfarePage(int page) throws IOException {
                return source.fetch(page);
            }
        };
        ReflectionTestUtils.setField(controller, "serviceKey", "fixture");
        return controller;
    }

    private static JsonNode page(int number, int total, int size) throws IOException {
        StringBuilder xml = new StringBuilder("<response><resultCode>00</resultCode>");
        xml.append("<pageNo>").append(number).append("</pageNo>");
        xml.append("<totalCount>").append(total).append("</totalCount>");
        for (int i = 1; i <= size; i++) {
            int id = (number - 1) * WelfarePageLoader.PAGE_SIZE + i;
            xml.append("<servList><servId>").append(id)
                    .append("</servId><servNm>지원</servNm></servList>");
        }
        return XML.readTree(xml.append("</response>").toString());
    }

    @Test
    void firstPageIsUsedOnceAndLastSingletonIsPreserved() {
        Map<Integer, Integer> calls = new ConcurrentHashMap<>();
        var response = controller(n -> {
            calls.merge(n, 1, Integer::sum);
            return page(n, 201, n == 3 ? 1 : 100);
        }).getAllWelfareDataParallel();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(Map.of(1, 1, 2, 1, 3, 1), calls);
        var rows = (List<?>) response.getBody().get("servList");
        assertEquals(201, rows.size());
        for (int i = 0; i < rows.size(); i++) {
            assertEquals(i + 1, ((JsonNode) rows.get(i)).path("servId").asInt());
        }
    }

    @Test
    void validEmptyListIsNotAnOutage() {
        var response = controller(n -> page(n, 0, 0)).getAllWelfareDataParallel();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(Map.of("servList", List.of()), response.getBody());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "<error>invalid</error>",
            "<r><totalCount>abc</totalCount></r>",
            "<r><resultCode>40</resultCode><totalCount>0</totalCount></r>",
            "<r><totalCount>1</totalCount></r>",
            "<r><totalCount>1</totalCount><servList><servId>X</servId></servList></r>",
            "<r><totalCount>0</totalCount><pageNo>2</pageNo></r>"
    })
    void invalidSuccessResponsesReturnBadGateway(String xml) {
        var response = controller(n -> XML.readTree(xml)).getAllWelfareDataParallel();
        assertEquals(HttpStatus.BAD_GATEWAY, response.getStatusCode());
        assertFalse(response.getBody().containsKey("servList"));
    }

    @Test
    void truncatedSecondPageDoesNotReturnPartialData() {
        var response = controller(n -> page(n, 102, n == 1 ? 100 : 1)).getAllWelfareDataParallel();
        assertEquals(HttpStatus.BAD_GATEWAY, response.getStatusCode());
    }

    @Test
    void timeoutIsNotCachedAndDoesNotLeakTheUpstreamUrl() {
        var fail = new AtomicBoolean(true);
        var controller = controller(n -> {
            if (n == 2 && fail.getAndSet(false)) throw new SocketTimeoutException("private-url");
            return page(n, 101, n == 1 ? 100 : 1);
        });
        var failure = controller.getAllWelfareDataParallel();
        assertEquals(HttpStatus.BAD_GATEWAY, failure.getStatusCode());
        assertFalse(failure.getBody().toString().contains("private-url"));
        assertEquals(HttpStatus.OK, controller.getAllWelfareDataParallel().getStatusCode());
    }

    @Test
    void overlappingRequestsShareOneDownload() throws Exception {
        var calls = new AtomicInteger();
        var fetching = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var loader = new WelfarePageLoader(n -> {
            calls.incrementAndGet();
            fetching.countDown();
            try {
                if (!release.await(5, TimeUnit.SECONDS)) throw new SocketTimeoutException();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IOException(e);
            }
            return page(n, 1, 1);
        });
        try (var clients = Executors.newFixedThreadPool(2)) {
            var first = clients.submit(loader::load);
            assertTrue(fetching.await(2, TimeUnit.SECONDS));
            var second = clients.submit(loader::load);
            try {
                assertThrows(TimeoutException.class, () -> second.get(150, TimeUnit.MILLISECONDS));
            } finally {
                release.countDown();
            }
            assertSame(first.get(), second.get());
            assertEquals(1, calls.get());
        }
    }
}
