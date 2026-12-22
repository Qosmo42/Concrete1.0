package {{package}};

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.rulesninja.rules.engine.adaptors.model.RuleResults;

import {{package}}.model.Customer;
import {{package}}.model.CustomerTier;
import {{package}}.model.Order;

class DiscountFlowTest {

    private final DiscountFlow flow = new DiscountFlow();

    private static Order order(CustomerTier tier, int yearsActive, double amount) {
        return new Order("O-1", new Customer("Ada", tier, yearsActive), amount);
    }

    @Test
    void aNewGoldCustomerGetsTheBaseDiscountOnly() throws Exception {
        Order order = order(CustomerTier.GOLD, 1, 200);

        RuleResults results = flow.price(order);

        assertEquals(20.0, order.getDiscountPercent());
        assertTrue(results.getRulesFired().isEmpty());
    }

    @Test
    void aLoyalSilverCustomerGetsTheBonus() throws Exception {
        Order order = order(CustomerTier.SILVER, 6, 200);

        RuleResults results = flow.price(order);

        assertEquals(20.0, order.getDiscountPercent());
        assertEquals(List.of("Loyalty Bonus"), results.getRulesFired());
    }

    @Test
    void aLoyalGoldCustomerIsCappedAtTwentyFivePercent() throws Exception {
        Order order = order(CustomerTier.GOLD, 8, 200);

        RuleResults results = flow.price(order);

        // 20 from the decision table + 10 loyalty bonus = 30, capped at 25 by the second step of the ruleflow
        assertEquals(25.0, order.getDiscountPercent());
        assertEquals(List.of("Loyalty Bonus", "Discount Cap"), results.getRulesFired());
        assertTrue(order.getReasons().contains("Discounts are capped at 25%"));
    }

    @Test
    void aLargeStandardOrderGetsFivePercent() throws Exception {
        Order order = order(CustomerTier.STANDARD, 0, 2500);

        flow.price(order);

        assertEquals(5.0, order.getDiscountPercent());
    }
}
