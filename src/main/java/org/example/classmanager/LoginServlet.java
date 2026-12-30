package org.example.classmanager;

import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

@WebServlet("/login")
public class LoginServlet extends HttpServlet {
    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws ServletException, IOException {
        req.setCharacterEncoding("UTF-8");
        String user = req.getParameter("username");
        String pass = req.getParameter("password");

        try (Connection conn = DBUtil.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE username=? AND password=?")) {

            ps.setString(1, user);
            ps.setString(2, pass); // 直接比对明文
            ResultSet rs = ps.executeQuery();

            if (rs.next()) {
                HttpSession session = req.getSession();
                session.setAttribute("username", rs.getString("username")); // 存一下用户名
                session.setAttribute("user_name", rs.getString("name"));
                session.setAttribute("duty", rs.getString("duty"));
                session.setAttribute("class_id", rs.getInt("class_id"));
                session.setAttribute("dorm_id", rs.getInt("dorm_id"));
                resp.sendRedirect("dashboard.jsp");
            } else {
                req.setAttribute("error", "账号或密码错误");
                req.getRequestDispatcher("index.jsp").forward(req, resp);
            }
        } catch (Exception e) {
            e.printStackTrace();
            resp.getWriter().write("数据库连接异常: " + e.getMessage());
        }
    }
}
