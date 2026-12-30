<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<%@ page import="java.sql.*, org.example.classmanager.DBUtil" %>
<%
    if (session.getAttribute("user_name") == null) {
        response.sendRedirect("index.jsp");
        return;
    }
    int classId = (Integer) session.getAttribute("class_id");
    int dormId = (Integer) session.getAttribute("dorm_id");
    String userName = (String) session.getAttribute("user_name");
    String duty = (String) session.getAttribute("duty");
    String dormName = "";

    try (Connection conn = DBUtil.getConnection();
         PreparedStatement ps = conn.prepareStatement("SELECT name FROM dorms WHERE id=?")) {
        ps.setInt(1, dormId);
        ResultSet rs = ps.executeQuery();
        if (rs.next()) dormName = rs.getString("name");
    } catch (Exception e) { }
%>
<html>
<head>
    <title>班级管理系统 - 控制台</title>
    <style>
        body { font-family: sans-serif; background: #f4f6f9; padding: 20px; margin: 0; }
        .header { background: #343a40; color: white; padding: 15px 20px; border-radius: 5px; display: flex; justify-content: space-between; align-items: center; }
        .header a { color: #ff6b6b; text-decoration: none; font-weight: bold; }
        .card { background: white; margin-top: 20px; padding: 20px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.1); }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #dee2e6; padding: 10px; text-align: left; }
        th { background-color: #e9ecef; }
        .total-row { font-weight: bold; background-color: #f8f9fa; color: #d9534f; }
        .form-inline { background: #e2e8f0; padding: 10px; border-radius: 5px; margin-bottom: 15px; display: flex; gap: 10px; align-items: center; }
        .form-inline input { padding: 5px; border: 1px solid #ccc; border-radius: 3px; }
        .form-inline button { padding: 5px 15px; background: #28a745; color: white; border: none; border-radius: 3px; cursor: pointer; }
    </style>
</head>
<body>
<div class="header">
    <h2>欢迎你，<%= userName %> (职务: <%= duty %>)</h2>
    <span style="font-size:13px"><a href="affairs.jsp" style="color:#93c5fd;margin-right:12px">班级事务管理（扩展）</a><a href="docs.jsp" style="color:#93c5fd;margin-right:12px">E-R 与接口取证</a></span>
    <a href="logout" onclick="return confirm('确定要退出吗？')">退出登录</a>
</div>

<!-- 1. 班级名册 -->
<div class="card">
    <h3>本班名册</h3>
    <table>
        <tr><th>姓名</th><th>职务</th><th>班级ID</th></tr>
        <% try (Connection conn = DBUtil.getConnection(); PreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE class_id=?")) {
            ps.setInt(1, classId); ResultSet rs = ps.executeQuery();
            while (rs.next()) { %>
        <tr><td><%= rs.getString("name") %></td><td><%= rs.getString("duty") %></td><td><%= rs.getInt("class_id") %></td></tr>
        <% } } catch (Exception e) { } %>
    </table>
</div>

<!-- 2. 本宿舍名单 -->
<div class="card">
    <h3>本宿舍名单 (<%= dormName %>)</h3>
    <table>
        <tr><th>姓名</th><th>职务</th><th>宿舍ID</th></tr>
        <% try (Connection conn = DBUtil.getConnection(); PreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE dorm_id=?")) {
            ps.setInt(1, dormId); ResultSet rs = ps.executeQuery();
            while (rs.next()) { %>
        <tr><td><%= rs.getString("name") %></td><td><%= rs.getString("duty") %></td><td><%= rs.getInt("dorm_id") %></td></tr>
        <% } } catch (Exception e) { } %>
    </table>
</div>

<!-- 3. 班费支出 -->
<div class="card">
    <h3>本班班费支出</h3>
    <% if ("班长".equals(duty) || "生活委员".equals(duty)) { %>
    <form class="form-inline" action="addClassExp" method="post">
        <span>记账：</span>
        <input type="number" step="0.01" name="amount" placeholder="金额" required>
        <input type="text" name="purpose" placeholder="用途说明" required>
        <button type="submit">添加</button>
    </form>
    <% } %>
    <table>
        <tr><th>日期</th><th>用途</th><th>金额(元)</th></tr>
        <% double totalClass = 0;
            try (Connection conn = DBUtil.getConnection(); PreparedStatement ps = conn.prepareStatement("SELECT * FROM class_expenses WHERE class_id=? ORDER BY expense_date DESC")) {
                ps.setInt(1, classId); ResultSet rs = ps.executeQuery();
                while (rs.next()) { totalClass += rs.getDouble("amount"); %>
        <tr><td><%= rs.getString("expense_date") %></td><td><%= rs.getString("purpose") %></td><td>¥ <%= rs.getDouble("amount") %></td></tr>
        <% } } catch (Exception e) { } %>
        <tr class="total-row"><td colspan="2">本班总计</td><td>¥ <%= totalClass %></td></tr>
    </table>
</div>

<!-- 4. 宿舍支出 -->
<div class="card">
    <h3>本宿舍支出 (<%= dormName %>)</h3>
    <% if ("宿舍长".equals(duty)) { %>
    <form class="form-inline" action="addDormExp" method="post">
        <span>记账：</span>
        <input type="number" step="0.01" name="amount" placeholder="金额" required>
        <input type="text" name="purpose" placeholder="用途说明" required>
        <button type="submit">添加</button>
    </form>
    <% } %>
    <table>
        <tr><th>日期</th><th>用途</th><th>金额(元)</th></tr>
        <% double totalDorm = 0;
            try (Connection conn = DBUtil.getConnection(); PreparedStatement ps = conn.prepareStatement("SELECT * FROM dorm_expenses WHERE dorm_id=? ORDER BY expense_date DESC")) {
                ps.setInt(1, dormId); ResultSet rs = ps.executeQuery();
                while (rs.next()) { totalDorm += rs.getDouble("amount"); %>
        <tr><td><%= rs.getString("expense_date") %></td><td><%= rs.getString("purpose") %></td><td>¥ <%= rs.getDouble("amount") %></td></tr>
        <% } } catch (Exception e) { } %>
        <tr class="total-row"><td colspan="2">宿舍总计</td><td>¥ <%= totalDorm %></td></tr>
    </table>
</div>
</body>
</html>