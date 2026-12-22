package {{package}};

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.is;

import org.junit.jupiter.api.Test;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;

/** Calls the REST endpoint that Kogito generates from Discount.dmn: POST /Discount (the DMN model name). */
@QuarkusTest
class DiscountDecisionsTest {

    private io.restassured.response.ValidatableResponse decide(String tier, double amount) {
        // The JSON property names are the DMN input data names, spaces included
        return given().contentType(ContentType.JSON)
            .body("""
                { "Customer Tier": "%s", "Order Amount": %s }
                """.formatted(tier, amount))
            .when().post("/Discount")
            .then().statusCode(200);
    }

    @Test
    void goldCustomersGetFifteenPercent() {
        decide("GOLD", 200)
            .body("'Discount Percent'", is(15))
            .body("'Final Amount'", is(170));
    }

    @Test
    void silverCustomersGetTenPercent() {
        decide("SILVER", 100).body("'Discount Percent'", is(10));
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() {
        decide("STANDARD", 2000)
            .body("'Discount Percent'", is(5))
            .body("'Final Amount'", is(1900));
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() {
        decide("STANDARD", 50).body("'Discount Percent'", is(0));
    }
}
