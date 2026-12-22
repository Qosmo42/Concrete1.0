package {{package}}.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class OrderTest {

    @Test
    void anOrderKeepsItsCustomerAndAmount() {
        Order order = new Order("O-1", new Customer("Ada", CustomerTier.GOLD, 7), 1200.0);

        assertEquals(CustomerTier.GOLD, order.getCustomer().getTier());
        assertEquals(1200.0, order.getAmount());
        assertEquals(0.0, order.getDiscountPercent());
        assertTrue(order.getReasons().isEmpty());
    }

    @Test
    void reasonsAreCollectedInOrder() {
        Order order = new Order();
        order.addReason("first");
        order.addReason("second");

        assertEquals(java.util.List.of("first", "second"), order.getReasons());
    }

    @Test
    void aNewCustomerIsStandardTier() {
        assertEquals(CustomerTier.STANDARD, new Customer().getTier());
    }
}
