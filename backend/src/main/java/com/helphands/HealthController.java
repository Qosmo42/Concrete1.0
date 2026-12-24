package com.helphands;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.sql.DataSource;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class HealthController {

  private final DataSource dataSource;
  private final Repos.Opportunities opps;
  private final Repos.Requests requests;

  HealthController(DataSource dataSource, Repos.Opportunities opps, Repos.Requests requests) {
    this.dataSource = dataSource;
    this.opps = opps;
    this.requests = requests;
  }

  @GetMapping("/health")
  public Map<String, Object> health() {
    String database = "unknown";
    try (var conn = dataSource.getConnection()) {
      String url = conn.getMetaData().getURL().toLowerCase();
      if (url.contains("sqlite")) {
        database = "sqlite";
      } else if (url.contains("mysql")) {
        database = "mysql";
      } else {
        database = conn.getMetaData().getDatabaseProductName().toLowerCase();
      }
    } catch (Exception ignored) {
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("status", "ok");
    body.put("service", "helphands-backend");
    body.put("database", database);
    body.put("opportunities", opps.count());
    body.put("helpRequests", requests.count());
    body.put("timestamp", Instant.now().toString());
    return body;
  }
}
