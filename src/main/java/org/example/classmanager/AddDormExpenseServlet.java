package org.example.classmanager;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.text.SimpleDateFormat;
import java.util.Date;

@WebServlet("/addDormExp")
public class AddDormExpenseServlet extends HttpServlet {
    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        req.setCharacterEncoding("UTF-8");
        HttpSession session = req.getSession();
        Integer dormId = (Integer) session.getAttribute("dorm_id");
        String duty = (String) session.getAttribute("duty");

        // 权限控制
        if (duty == null || !duty.equals("宿舍长")) {
            resp.sendRedirect("dashboard.jsp?err=noPermission");
            return;
        }

        String amount = req.getParameter("amount");
        String purpose = req.getParameter("purpose");
        String date = new SimpleDateFormat("yyyy-MM-dd").format(new Date());

        try (Connection conn = DBUtil.getConnection();
             PreparedStatement ps = conn.prepareStatement("INSERT INTO dorm_expenses(dorm_id, amount, purpose, expense_date) VALUES(?,?,?,?)")) {
            ps.setInt(1, dormId);
            ps.setDouble(2, Double.parseDouble(amount));
            ps.setString(3, purpose);
            ps.setString(4, date);
            ps.executeUpdate();
            resp.sendRedirect("dashboard.jsp");
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
