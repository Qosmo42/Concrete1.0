package {{package}};

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;

class DiscountDecisionsTest {

    private final DiscountDecisions decisions = new DiscountDecisions();

    private static void assertNumber(double expected, BigDecimal actual) {
        assertEquals(0, BigDecimal.valueOf(expected).compareTo(actual), "expected " + expected + " but was " + actual);
    }

    @Test
    void goldCustomersGetFifteenPercent() throws Exception {
        DiscountDecisions.Discount discount = decisions.decide("GOLD", 200);

        assertNumber(15, discount.percent());
        assertNumber(170, discount.finalAmount());
    }

    @Test
    void silverCustomersGetTenPercent() throws Exception {
        assertNumber(10, decisions.decide("SILVER", 100).percent());
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() throws Exception {
        DiscountDecisions.Discount discount = decisions.decide("STANDARD", 2000);

        assertNumber(5, discount.percent());
        assertNumber(1900, discount.finalAmount());
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() throws Exception {
        assertNumber(0, decisions.decide("STANDARD", 50).percent());
    }

    @Test
    void aTierThatNoRowNamesFallsThroughToTheAmountRows() throws Exception {
        // The table has hit policy FIRST: PLATINUM matches no tier row, so the amount rows decide
        assertNumber(5, decisions.decide("PLATINUM", 2000).percent());
        assertNumber(0, decisions.decide("PLATINUM", 50).percent());
    }
}
