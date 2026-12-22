package {{package}};

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;

/** Calls the REST endpoint that Kogito generates from DiscountFlow.bpmn: POST /discount_flow (the process id). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DiscountFlowTest {

    @Autowired
    TestRestTemplate rest;

    @SuppressWarnings("unchecked")
    private Map<String, Object> price(String tier, int yearsActive, double amount) {
        Map<String, Object> order = Map.of("id", "O-1", "amount", amount,
            "customer", Map.of("name", "Ada", "tier", tier, "yearsActive", yearsActive));
        ResponseEntity<Map> response = rest.postForEntity("/discount_flow", Map.of("order", order), Map.class);
        assertThat(response.getStatusCode().value()).isEqualTo(201);
        return (Map<String, Object>) response.getBody().get("order");
    }

    private static double percent(Map<String, Object> order) {
        return ((Number) order.get("discountPercent")).doubleValue();
    }

    @Test
    void aNewGoldCustomerGetsTheBaseDiscountOnly() {
        assertThat(percent(price("GOLD", 1, 200))).isEqualTo(20.0);
    }

    @Test
    @SuppressWarnings("unchecked")
    void aLoyalSilverCustomerGetsTheBonus() {
        Map<String, Object> order = price("SILVER", 6, 200);
        assertThat(percent(order)).isEqualTo(20.0);
        assertThat((List<String>) order.get("reasons")).contains("Customers of 5 or more years get 10 points more");
    }

    @Test
    @SuppressWarnings("unchecked")
    void aLoyalGoldCustomerIsCappedAtTwentyFivePercent() {
        Map<String, Object> order = price("GOLD", 8, 200);
        assertThat(percent(order)).isEqualTo(25.0);
        assertThat((List<String>) order.get("reasons")).contains("Discounts are capped at 25%");
    }

    @Test
    void aLargeStandardOrderGetsFivePercent() {
        assertThat(percent(price("STANDARD", 0, 2500))).isEqualTo(5.0);
    }
}
