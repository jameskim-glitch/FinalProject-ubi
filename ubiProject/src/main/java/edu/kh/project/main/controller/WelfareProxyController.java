package edu.kh.project.main.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.xml.XmlMapper;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutionException;

@CrossOrigin(origins = "*")
@RestController
@RequestMapping("/api/welfare-curl")
public class WelfareProxyController {

    @Value("${WELFARE_API_SERVICE_KEY:${welfare.api.service-key:}}")
    private String serviceKey;

    @Value("${VWORLD_API_KEY:}")
    private String apiKey;

    @Value("${YOUTH_API_KEY:}")
    private String youthApiKey;

    private final ObjectMapper jsonMapper = new ObjectMapper();
    private final XmlMapper xmlMapper = new XmlMapper();
    private final WelfarePageLoader welfarePages = new WelfarePageLoader(this::readWelfarePage);

    @GetMapping("/welfare-list/all")
    public ResponseEntity<Map<String, Object>> getAllWelfareDataParallel() {
        if (serviceKey.isBlank()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }

        try {
            return ResponseEntity.ok(Map.of("servList", welfarePages.load()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        } catch (ExecutionException e) {
            // 외부 요청 URL과 인증키가 예외 메시지에 포함될 수 있어 응답에 담지 않는다.
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("error", "복지로 전체 목록을 가져오지 못했습니다."));
        }
    }

    JsonNode readWelfarePage(int page) throws IOException {
        String url = UriComponentsBuilder
                .fromUriString("https://apis.data.go.kr/B554287/LocalGovernmentWelfareInformations/LcgvWelfarelist")
                .queryParam("serviceKey", serviceKey)
                .queryParam("pageNo", page)
                .queryParam("numOfRows", WelfarePageLoader.PAGE_SIZE)
                .build(false)
                .toUriString();

        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(3_000);
            conn.setReadTimeout(5_000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Accept", "application/xml");
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IOException("복지로 목록 요청 실패");
            }
            try (InputStream body = conn.getInputStream()) {
                return xmlMapper.readTree(body);
            }
        } finally {
            conn.disconnect();
        }
    }

    @GetMapping("/reverse-geocode")
    public ResponseEntity<String> reverseGeocode(
        @RequestParam("lon") double lon, 
        @RequestParam("lat") double lat
    ) throws IOException {
        if (apiKey.isBlank()) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();

        String url = "https://api.vworld.kr/req/address?service=address" +
                     "&request=getAddress" +
                     "&version=2.0&format=json&type=PARCEL" +
                     "&point=" + lon + "," + lat +
                     "&crs=epsg:4326&key=" + apiKey;

        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestMethod("GET");

        try (BufferedReader in = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {

            StringBuilder response = new StringBuilder();
            String line;

            while ((line = in.readLine()) != null) {
                response.append(line);
            }

            return ResponseEntity.ok(response.toString());
        }
    }

    @GetMapping("/youth-policy")
    public ResponseEntity<Map<String, Object>> proxyYouthPolicy(
            @RequestParam(name = "pageNum", defaultValue = "1") String pageNum,
            @RequestParam(name = "pageSize", defaultValue = "10") String pageSize
    ) {
        final int page;
        final int size;
        try {
            page = Integer.parseInt(pageNum);
            size = Integer.parseInt(pageSize);
            if (page < 1 || size < 1 || size > 100) throw new NumberFormatException();
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "잘못된 페이지 요청입니다."));
        }
        if (youthApiKey.isBlank()) return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        try {
            return ResponseEntity.ok(YouthPolicyResponse.normalize(readYouthPage(page, size), page, size));
        } catch (IOException | IllegalArgumentException e) {
            // 예외 메시지에 인증키가 포함된 요청 URL이 있을 수 있다.
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("error", "청년 정책 목록을 가져오지 못했습니다."));
        }
    }

    Map<?, ?> readYouthPage(int page, int size) throws IOException {
        String url = UriComponentsBuilder
                .fromHttpUrl("https://www.youthcenter.go.kr/go/ythip/getPlcy")
                .queryParam("apiKeyNm", youthApiKey)
                .queryParam("pageNum", page)
                .queryParam("pageSize", size)
                .queryParam("pageType", 1)
                .queryParam("rtnType", "json")
                .build(false)
                .toUriString();

        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(3_000);
            conn.setReadTimeout(5_000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "Mozilla/5.0");
            conn.setRequestProperty("Accept", "application/json");
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IOException("청년 정책 목록 요청 실패");
            }
            try (InputStream body = conn.getInputStream()) {
                return jsonMapper.readValue(body, Map.class);
            }
        } finally {
            conn.disconnect();
        }
    }
    
    @GetMapping("/welfare-detail")
    public Map<String, Object> getWelfareDetail(@RequestParam("servId") String servId) {
        try {

            String urlStr = UriComponentsBuilder
                .fromHttpUrl("https://apis.data.go.kr/B554287/LocalGovernmentWelfareInformations/LcgvWelfaredetailed")
                .queryParam("serviceKey", serviceKey)
                .queryParam("servId", servId)
                .build(false)
                .toUriString();

            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/xml");

            int responseCode = conn.getResponseCode();
            
            BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
            StringBuilder responseStrBuilder = new StringBuilder();
            String line;
            while ((line = in.readLine()) != null) responseStrBuilder.append(line);
            in.close();

            String responseStr = responseStrBuilder.toString();
            
            JsonNode root = xmlMapper.readTree(responseStr);

            return Map.of("detail", root); // ✅ 핵심 수정 포인트

        } catch (Exception e) {
            throw new RuntimeException("복지 상세정보 조회 실패");
        }
    }
}
