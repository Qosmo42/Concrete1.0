package com.helphands;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;

class ApiExceptionHandlerTest {

  private final ApiExceptionHandler handler = new ApiExceptionHandler();

  @Test
  void handleStatusFormatsNotFoundResponse() {
    ResponseStatusException ex = new ResponseStatusException(HttpStatus.NOT_FOUND, "Opportunity not found");
    ResponseEntity<Map<String, Object>> response = handler.handleStatus(ex);

    assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
    Map<String, Object> body = response.getBody();
    assertNotNull(body);
    assertEquals(404, body.get("status"));
    assertEquals("Not Found", body.get("error"));
    assertEquals("Opportunity not found", body.get("message"));
    assertNotNull(body.get("timestamp"));
  }

  @Test
  void handleStatusFormatsConflictResponse() {
    ResponseStatusException ex = new ResponseStatusException(HttpStatus.CONFLICT, "Already applied");
    ResponseEntity<Map<String, Object>> response = handler.handleStatus(ex);

    assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
    Map<String, Object> body = response.getBody();
    assertNotNull(body);
    assertEquals(409, body.get("status"));
    assertEquals("Conflict", body.get("error"));
    assertEquals("Already applied", body.get("message"));
  }
}
