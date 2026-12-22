package {{package}};

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;

/** Calls the REST endpoint that Kogito generates from the DiscountUnit rule unit and its Orders query. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DiscountRulesTest {

    @Autowired
    TestRestTemplate rest;

    private Map<String, Object> discount(String tier, double amount) {
        Map<String, Object> order = Map.of("id", "O-1", "amount", amount,
            "customer", Map.of("name", "Ada", "tier", tier, "yearsActive", 3));
        ResponseEntity<List<Map<String, Object>>> response = rest.exchange("/orders", HttpMethod.POST,
            new HttpEntity<>(Map.of("orders", List.of(order))), new ParameterizedTypeReference<>() { });
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        return response.getBody().get(0);
    }

    private static double percent(Map<String, Object> order) {
        return ((Number) order.get("discountPercent")).doubleValue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void goldCustomersGetFifteenPercent() {
        Map<String, Object> order = discount("GOLD", 100);
        assertThat(percent(order)).isEqualTo(15.0);
        assertThat((List<String>) order.get("reasons")).contains("Gold customers get 15%");
    }

    @Test
    void silverCustomersGetTenPercent() {
        assertThat(percent(discount("SILVER", 100))).isEqualTo(10.0);
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() {
        assertThat(percent(discount("STANDARD", 2500))).isEqualTo(5.0);
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() {
        assertThat(percent(discount("STANDARD", 50))).isEqualTo(0.0);
    }
}
