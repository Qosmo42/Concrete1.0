package {{package}};

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;

/** Calls the REST endpoint that Kogito generates from Discount.dmn: POST /Discount (the DMN model name). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DiscountDecisionsTest {

    @Autowired
    TestRestTemplate rest;

    @SuppressWarnings("unchecked")
    private Map<String, Object> decide(String tier, double amount) {
        // The JSON property names are the DMN input data names, spaces included
        ResponseEntity<Map> response = rest.postForEntity("/Discount",
            Map.of("Customer Tier", tier, "Order Amount", amount), Map.class);
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        return response.getBody();
    }

    private static double number(Map<String, Object> result, String decision) {
        return ((Number) result.get(decision)).doubleValue();
    }

    @Test
    void goldCustomersGetFifteenPercent() {
        Map<String, Object> result = decide("GOLD", 200);
        assertThat(number(result, "Discount Percent")).isEqualTo(15.0);
        assertThat(number(result, "Final Amount")).isEqualTo(170.0);
    }

    @Test
    void silverCustomersGetTenPercent() {
        assertThat(number(decide("SILVER", 100), "Discount Percent")).isEqualTo(10.0);
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() {
        Map<String, Object> result = decide("STANDARD", 2000);
        assertThat(number(result, "Discount Percent")).isEqualTo(5.0);
        assertThat(number(result, "Final Amount")).isEqualTo(1900.0);
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() {
        assertThat(number(decide("STANDARD", 50), "Discount Percent")).isEqualTo(0.0);
    }
}
