package org.example.classmanager.affairs.web;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.example.classmanager.affairs.dao.AffairDao;
import org.example.classmanager.affairs.db.AppDb;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** 元数据接口：输出建表语句、E-R 关系、接口清单与数据库实时查询结果，供联调与报告取证。 */
@WebServlet("/api/meta")
public class MetaServlet extends ApiBaseServlet {
    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("schema", AppDb.SCHEMA);
            data.put("dbPath", AppDb.defaultPath().toString());
            data.put("er", new String[]{
                    "users (1) ──< affairs (N)  发布：affairs.publisher_id → users.id",
                    "users (1) ──< affair_comments (N) 评论：affair_comments.user_id → users.id",
                    "affairs (1) ──< affair_comments (N) 归属：affair_comments.affair_id → affairs.id ON DELETE CASCADE"
            });
            data.put("counts", AffairDao.counts());
            data.put("users", AffairDao.users());
            data.put("affairs", AffairDao.list(null, null));
            data.put("api", new String[]{
                    "GET    /api/health                  健康检查：服务与数据库状态",
                    "GET    /api/session                 查询当前会话用户",
                    "POST   /api/session                 切换当前会话用户",
                    "GET    /api/affairs                 事务列表（status/keyword 过滤）",
                    "GET    /api/affairs/{id}            事务详情（含评论）",
                    "POST   /api/affairs                 新增事务 -> 201",
                    "PUT    /api/affairs/{id}            修改事务 -> 200",
                    "DELETE /api/affairs/{id}            删除事务 -> 204",
                    "GET    /api/affairs/{id}/comments   评论列表",
                    "POST   /api/affairs/{id}/comments   发表评论 -> 201",
                    "GET    /api/meta                    建表语句与实时数据库取证"
            });
            ok(resp, 200, data);
        } catch (Exception e) {
            fail(resp, 500, "元数据读取失败：" + e.getMessage());
        }
    }
}
