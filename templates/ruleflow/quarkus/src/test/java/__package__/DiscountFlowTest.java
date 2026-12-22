package {{package}};

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;

import org.junit.jupiter.api.Test;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;

/** Calls the REST endpoint that Kogito generates from DiscountFlow.bpmn: POST /discount_flow (the process id). */
@QuarkusTest
class DiscountFlowTest {

    private io.restassured.response.ValidatableResponse price(String tier, int yearsActive, double amount) {
        return given().contentType(ContentType.JSON)
            .body("""
                { "order": { "id": "O-1", "amount": %s,
                             "customer": { "name": "Ada", "tier": "%s", "yearsActive": %d } } }
                """.formatted(amount, tier, yearsActive))
            .when().post("/discount_flow")
            .then().statusCode(201);
    }

    @Test
    void aNewGoldCustomerGetsTheBaseDiscountOnly() {
        price("GOLD", 1, 200).body("order.discountPercent", is(20.0f));
    }

    @Test
    void aLoyalSilverCustomerGetsTheBonus() {
        price("SILVER", 6, 200)
            .body("order.discountPercent", is(20.0f))
            .body("order.reasons", hasItem("Customers of 5 or more years get 10 points more"));
    }

    @Test
    void aLoyalGoldCustomerIsCappedAtTwentyFivePercent() {
        price("GOLD", 8, 200)
            .body("order.discountPercent", is(25.0f))
            .body("order.reasons", hasItem("Discounts are capped at 25%"));
    }

    @Test
    void aLargeStandardOrderGetsFivePercent() {
        price("STANDARD", 0, 2500).body("order.discountPercent", is(5.0f));
    }
}
