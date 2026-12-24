package com.helphands;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

class HealthControllerTest {

  private HealthController controllerForJdbcUrl(String jdbcUrl) throws Exception {
    DataSource ds = mock(DataSource.class);
    Connection conn = mock(Connection.class);
    DatabaseMetaData meta = mock(DatabaseMetaData.class);
    Repos.Opportunities opps = mock(Repos.Opportunities.class);
    Repos.Requests requests = mock(Repos.Requests.class);

    when(ds.getConnection()).thenReturn(conn);
    when(conn.getMetaData()).thenReturn(meta);
    when(meta.getURL()).thenReturn(jdbcUrl);
    when(opps.count()).thenReturn(8L);
    when(requests.count()).thenReturn(3L);

    return new HealthController(ds, opps, requests);
  }

  @Test
  void healthReportsMysqlDatabaseAndCounts() throws Exception {
    HealthController controller = controllerForJdbcUrl("jdbc:mysql://localhost:3306/helphands");
    Map<String, Object> body = controller.health();

    assertEquals("ok", body.get("status"));
    assertEquals("helphands-backend", body.get("service"));
    assertEquals("mysql", body.get("database"));
    assertEquals(8L, body.get("opportunities"));
    assertEquals(3L, body.get("helpRequests"));
    assertNotNull(body.get("timestamp"));
  }

  @Test
  void healthReportsSqliteDatabase() throws Exception {
    HealthController controller = controllerForJdbcUrl("jdbc:sqlite:helphands.db");
    Map<String, Object> body = controller.health();

    assertEquals("ok", body.get("status"));
    assertEquals("sqlite", body.get("database"));
  }
}
