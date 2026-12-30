package org.example.classmanager.affairs.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST 接口公共基类：统一 CORS 放行、JSON 响应格式与会话身份读取。
 * 表现层只处理协议与响应，业务规则交给 Service 层。
 */
public abstract class ApiBaseServlet extends HttpServlet {
    protected static final ObjectMapper JSON = new ObjectMapper();
    private static final String SESSION_KEY = "currentUserId";

    @Override
    protected void service(HttpServletRequest req, HttpServletResponse resp) throws IOException, ServletException {
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setContentType("application/json; charset=UTF-8");
        applyCors(req, resp);
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())) {
            resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
            return;
        }
        super.service(req, resp);
    }

    /** 跨域源于浏览器同源策略，需后端显式放行来源、方法与请求头。 */
    private void applyCors(HttpServletRequest req, HttpServletResponse resp) {
        String origin = req.getHeader("Origin");
        if (origin != null && (origin.startsWith("http://localhost:")
                || origin.startsWith("http://127.0.0.1:"))) {
            resp.setHeader("Access-Control-Allow-Origin", origin);
            resp.setHeader("Vary", "Origin");
            resp.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
            resp.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
            resp.setHeader("Access-Control-Allow-Credentials", "true");
            resp.setHeader("Access-Control-Expose-Headers",
                    "Access-Control-Allow-Origin, Access-Control-Allow-Methods, Access-Control-Allow-Headers, Vary");
            resp.setHeader("Access-Control-Max-Age", "3600");
        }
    }

    protected void ok(HttpServletResponse resp, int status, Object data) throws IOException {
        resp.setStatus(status);
        resp.getWriter().write(JSON.writeValueAsString(Map.of(
                "code", 0, "message", "ok", "data", data == null ? Map.of() : data)));
    }

    protected void fail(HttpServletResponse resp, int status, String message) throws IOException {
        resp.setStatus(status);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", status);
        body.put("message", message);
        body.put("data", Map.of());
        resp.getWriter().write(JSON.writeValueAsString(body));
    }

    @SuppressWarnings("unchecked")
    protected Map<String, Object> body(HttpServletRequest req) throws IOException {
        String text = req.getReader().lines().reduce("", (a, b) -> a + b).trim();
        if (text.isEmpty()) return Map.of();
        Object parsed = JSON.readValue(text, Object.class);
        return parsed instanceof Map ? (Map<String, Object>) parsed : Map.of();
    }

    /** 从 HttpSession 获取当前用户，而不是信任前端提交或硬编码 publisher_id=1。 */
    protected int currentUserId(HttpServletRequest req) {
        HttpSession session = req.getSession(true);
        Object id = session.getAttribute(SESSION_KEY);
        return id instanceof Number ? ((Number) id).intValue() : 0;
    }

    protected void setCurrentUserId(HttpServletRequest req, int id) {
        req.getSession(true).setAttribute(SESSION_KEY, id);
    }

    protected static int parseId(String raw) {
        try {
            int id = Integer.parseInt(raw);
            return id > 0 ? id : 0;
        } catch (Exception e) {
            return 0;
        }
    }
}
