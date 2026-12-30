package org.example.classmanager.affairs.web;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.example.classmanager.affairs.dao.AffairDao;

import java.io.IOException;
import java.util.Map;

/** 身份会话接口：GET 查询当前用户，POST 切换当前用户，用于验证 publisher_id 来自会话。 */
@WebServlet("/api/session")
public class SessionServlet extends ApiBaseServlet {
    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            int id = currentUserId(req);
            if (id == 0) {
                setCurrentUserId(req, 4); // 默认以「普通学生」身份进入，避免任何写死为 1 的假设
                id = 4;
            }
            ok(resp, 200, currentUser(id));
        } catch (Exception e) {
            fail(resp, 500, "会话读取失败：" + e.getMessage());
        }
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            int id = parseId(str(body(req).get("userId")));
            if (id == 0) { fail(resp, 400, "请选择有效的用户"); return; }
            Map<String, Object> user = currentUser(id);
            if (user == null) { fail(resp, 404, "用户不存在，id=" + id); return; }
            setCurrentUserId(req, id);
            ok(resp, 200, user);
        } catch (Exception e) {
            fail(resp, 500, "身份切换失败：" + e.getMessage());
        }
    }

    private static Map<String, Object> currentUser(int id) throws Exception {
        for (Map<String, Object> u : AffairDao.users()) {
            if (((Number) u.get("id")).intValue() == id) return u;
        }
        return null;
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }
}
