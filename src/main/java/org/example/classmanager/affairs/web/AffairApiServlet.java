package org.example.classmanager.affairs.web;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.example.classmanager.affairs.dao.AffairDao;
import org.example.classmanager.affairs.service.AffairService;

import java.io.IOException;
import java.sql.SQLException;
import java.util.Map;

/**
 * 事务资源 REST 接口：URI 表示资源，HTTP 方法表示操作。
 * GET /api/affairs            列表（可按 status、keyword 过滤）
 * GET /api/affairs/{id}       单条详情（含评论）
 * POST /api/affairs           新增（201）
 * PUT /api/affairs/{id}       修改（200）
 * DELETE /api/affairs/{id}    删除（204）
 * GET|POST /api/affairs/{id}/comments  评论查询与发表
 */
@WebServlet("/api/affairs/*")
public class AffairApiServlet extends ApiBaseServlet {

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            String[] seg = segments(req);
            if (seg.length == 0) {
                ok(resp, 200, AffairService.list(req.getParameter("status"), req.getParameter("keyword")));
                return;
            }
            int id = parseId(seg[0]);
            if (id == 0) { fail(resp, 400, "非法事务 id"); return; }
            Map<String, Object> one = AffairService.get(id);
            if (seg.length == 2 && "comments".equals(seg[1])) {
                ok(resp, 200, AffairDao.comments(id));
                return;
            }
            one.put("comments", AffairDao.comments(id));
            ok(resp, 200, one);
        } catch (AffairService.ValidationException e) {
            fail(resp, 400, e.getMessage());
        } catch (AffairService.NotFoundException e) {
            fail(resp, 404, e.getMessage());
        } catch (Exception e) {
            fail(resp, 500, "服务异常：" + e.getMessage());
        }
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        int userId = currentUserId(req);
        if (userId == 0) { fail(resp, 401, "请先在页面中确认当前用户身份"); return; }
        try {
            String[] seg = segments(req);
            if (seg.length == 2 && "comments".equals(seg[1])) {
                int id = parseId(seg[0]);
                if (id == 0) { fail(resp, 400, "非法事务 id"); return; }
                Map<String, Object> body = body(req);
                ok(resp, 201, AffairService.addComment(id, userId, str(body.get("content"))));
                return;
            }
            if (seg.length != 0) { fail(resp, 404, "接口不存在"); return; }
            Map<String, Object> created = AffairService.create(body(req), userId);
            ok(resp, 201, created);
        } catch (AffairService.ValidationException e) {
            fail(resp, 400, e.getMessage());
        } catch (AffairService.NotFoundException e) {
            fail(resp, 404, e.getMessage());
        } catch (Exception e) {
            fail(resp, 500, "服务异常：" + e.getMessage());
        }
    }

    @Override
    protected void doPut(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        int userId = currentUserId(req);
        if (userId == 0) { fail(resp, 401, "请先在页面中确认当前用户身份"); return; }
        try {
            String[] seg = segments(req);
            if (seg.length != 1) { fail(resp, 404, "接口不存在"); return; }
            int id = parseId(seg[0]);
            if (id == 0) { fail(resp, 400, "非法事务 id"); return; }
            ok(resp, 200, AffairService.update(id, body(req)));
        } catch (AffairService.ValidationException e) {
            fail(resp, 400, e.getMessage());
        } catch (AffairService.NotFoundException e) {
            fail(resp, 404, e.getMessage());
        } catch (Exception e) {
            fail(resp, 500, "服务异常：" + e.getMessage());
        }
    }

    @Override
    protected void doDelete(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        int userId = currentUserId(req);
        if (userId == 0) { fail(resp, 401, "请先在页面中确认当前用户身份"); return; }
        try {
            String[] seg = segments(req);
            if (seg.length != 1) { fail(resp, 404, "接口不存在"); return; }
            int id = parseId(seg[0]);
            if (id == 0) { fail(resp, 400, "非法事务 id"); return; }
            AffairService.delete(id);
            resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
        } catch (AffairService.NotFoundException e) {
            fail(resp, 404, e.getMessage());
        } catch (SQLException e) {
            fail(resp, 500, "服务异常：" + e.getMessage());
        } catch (Exception e) {
            fail(resp, 500, "服务异常：" + e.getMessage());
        }
    }

    private static String[] segments(HttpServletRequest req) {
        String p = req.getPathInfo();
        if (p == null || p.isBlank() || "/".equals(p)) return new String[0];
        return p.substring(1).split("/");
    }

    private static String str(Object o) { return o == null ? "" : String.valueOf(o); }
}
