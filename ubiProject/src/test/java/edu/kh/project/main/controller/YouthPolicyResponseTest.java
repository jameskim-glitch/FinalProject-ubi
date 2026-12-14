package edu.kh.project.main.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class YouthPolicyResponseTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    private static Map<?, ?> page(String json, int number) throws IOException {
        Map<?, ?> body = JSON.readValue(json, Map.class);
        return (Map<?, ?>) YouthPolicyResponse.normalize(body, number, 100).get("result");
    }

    @Test
    void bothLayoutsPreserveLongPolicyNumbersAndRegionCodes() throws IOException {
        var direct = page("""
                {"result":{"totalCount":101,
                 "youthPolicyList":[{"plcyNo":"20260810005400113328","zipCd":"41281"}]}}
                """, 2);
        var nested = page("""
                {"resultCode":200,"result":{"pagging":{"totCount":"101","pageNum":2,"pageSize":100},
                 "youthPolicyList":[{"plcyNo":20260810005400113328,"zipCd":"41281"}]}}
                """, 2);
        assertEquals(direct, nested);
        assertEquals(101, nested.get("totalCount"));
        assertEquals(List.of(Map.of("plcyNo", "20260810005400113328", "zipCd", "41281")),
                nested.get("youthPolicyList"));
        assertEquals(false, nested.get("partial"));
    }

    @Test
    void legitimateEmptyAndPartialPagesAreDistinct() throws IOException {
        var empty = page("""
                {"result":{"totalCount":0,"youthPolicyList":[]}}
                """, 1);
        assertEquals(0, empty.get("totalCount"));
        assertEquals(false, empty.get("partial"));
        var shortPage = page("""
                {"result":{"totalCount":102,"youthPolicyList":[{"plcyNo":1}]}}
                """, 2);
        assertEquals(true, shortPage.get("partial"));
        assertEquals(1, ((List<?>) shortPage.get("youthPolicyList")).size());
        var flagged = page("""
                {"partial":true,"result":{"totalCount":0,"youthPolicyList":[]}}
                """, 1);
        assertEquals(true, flagged.get("partial"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"resultCode\":500,\"result\":{\"totalCount\":0,\"youthPolicyList\":[]}}",
            "{}", "{\"result\":{\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":null,\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":\"invalid\",\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":-1,\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":1.5,\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":0,\"pagging\":{\"totCount\":1},\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":0,\"youthPolicyList\":{}}}",
            "{\"result\":{\"totalCount\":1,\"youthPolicyList\":[]}}",
            "{\"result\":{\"totalCount\":0,\"youthPolicyList\":[{}]}}",
            "{\"result\":{\"totalCount\":0,\"pageNum\":2,\"youthPolicyList\":[]}}",
            "{\"result\":{\"pagging\":{\"totCount\":0,\"pageNum\":2},\"youthPolicyList\":[]}}",
            "{\"result\":{\"pagging\":{\"totCount\":0,\"pageSize\":10},\"youthPolicyList\":[]}}"
    })
    void malformedPagesAreNotEmptySuccess(String json) {
        assertThrows(IOException.class, () -> page(json, 1));
    }

    @Test
    void controllerRejectsInvalidRequestsAndSanitizesUpstreamErrors() {
        var controller = new WelfareProxyController() {
            @Override
            Map<?, ?> readYouthPage(int page, int size) throws IOException {
                throw new SocketTimeoutException("private-url");
            }
        };
        ReflectionTestUtils.setField(controller, "youthApiKey", "");
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, controller.proxyYouthPolicy("1", "100").getStatusCode());
        ReflectionTestUtils.setField(controller, "youthApiKey", "fixture");
        assertEquals(HttpStatus.BAD_REQUEST, controller.proxyYouthPolicy("0", "100").getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, controller.proxyYouthPolicy("1", "101").getStatusCode());
        var failure = controller.proxyYouthPolicy("1", "100");
        assertEquals(HttpStatus.BAD_GATEWAY, failure.getStatusCode());
        assertFalse(failure.getBody().toString().contains("private-url"));
    }
}
