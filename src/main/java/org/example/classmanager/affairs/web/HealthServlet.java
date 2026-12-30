package org.example.classmanager.affairs.web;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.example.classmanager.affairs.dao.AffairDao;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** 健康检查接口：返回服务与数据库可用状态。 */
@WebServlet("/api/health")
public class HealthServlet extends ApiBaseServlet {
    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            int users = AffairDao.users().size();
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("status", "ok");
            data.put("db", "connected");
            data.put("engine", "SQLite (JDBC)");
            data.put("users", users);
            data.put("time", org.example.classmanager.affairs.db.AppDb.now());
            ok(resp, 200, data);
        } catch (Exception e) {
            fail(resp, 500, "数据库不可用：" + e.getMessage());
        }
    }
}
