package {{package}};

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.rulesninja.rules.engine.adaptors.model.RuleResults;

import {{package}}.model.Customer;
import {{package}}.model.CustomerTier;
import {{package}}.model.Order;

class DiscountRulesTest {

    private final DiscountRules rules = new DiscountRules();

    private static Order order(CustomerTier tier, double amount) {
        return new Order("O-1", new Customer("Ada", tier, 3), amount);
    }

    @Test
    void goldCustomersGetFifteenPercent() throws Exception {
        Order order = order(CustomerTier.GOLD, 100);

        RuleResults results = rules.applyDiscount(order);

        assertEquals(15.0, order.getDiscountPercent());
        assertEquals(List.of("Gold Customer Discount"), results.getRulesFired());
        assertEquals(List.of("Gold customers get 15%"), order.getReasons());
    }

    @Test
    void silverCustomersGetTenPercent() throws Exception {
        Order order = order(CustomerTier.SILVER, 100);

        rules.applyDiscount(order);

        assertEquals(10.0, order.getDiscountPercent());
    }

    @Test
    void aLargeOrderFromAStandardCustomerGetsFivePercent() throws Exception {
        Order order = order(CustomerTier.STANDARD, 2500);

        rules.applyDiscount(order);

        assertEquals(5.0, order.getDiscountPercent());
    }

    @Test
    void aSmallOrderFromAStandardCustomerGetsNothing() throws Exception {
        Order order = order(CustomerTier.STANDARD, 50);

        RuleResults results = rules.applyDiscount(order);

        assertEquals(0.0, order.getDiscountPercent());
        assertTrue(results.getRulesFired().isEmpty());
    }

    @Test
    void theFirstMatchingRuleWins() throws Exception {
        Order order = order(CustomerTier.GOLD, 5000);

        RuleResults results = rules.applyDiscount(order);

        assertEquals(15.0, order.getDiscountPercent());
        assertEquals(1, results.getFiredRuleCount());
    }
}
