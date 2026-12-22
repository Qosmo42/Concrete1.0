package {{package}};

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;

import org.junit.jupiter.api.Test;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;

@QuarkusTest
class DiscountRulesTest {

    private static String order(String tier, double amount) {
        return """
            { "orders": [ { "id": "O-1", "amount": %s,
                            "customer": { "name": "Ada", "tier": "%s", "yearsActive": 3 } } ] }
            """.formatted(amount, tier);
    }

    private io.restassured.response.ValidatableResponse discount(String body) {
        return given().contentType(ContentType.JSON).body(body)
            .when().post("/orders")
            .then().statusCode(200);
    }

    @Test
    void goldCustomersGetFifteenPercent() {
        discount(order("GOLD", 100))
            .body("[0].discountPercent", is(15.0f))
            .body("[0].reasons", hasItem("Gold customers get 15%"));
    }

    @Test
    void silverCustomersGetTenPercent() {
        discount(order("SILVER", 100)).body("[0].discountPercent", is(10.0f));
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() {
        discount(order("STANDARD", 2500)).body("[0].discountPercent", is(5.0f));
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() {
        discount(order("STANDARD", 50)).body("[0].discountPercent", is(0.0f));
    }
}
