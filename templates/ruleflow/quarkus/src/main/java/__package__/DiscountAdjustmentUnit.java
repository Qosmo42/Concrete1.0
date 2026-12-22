package {{package}};

import org.drools.ruleunits.api.DataSource;
import org.drools.ruleunits.api.DataStore;
import org.drools.ruleunits.api.RuleUnitData;

import {{package}}.model.Order;

/**
 * A rule unit: the data the adjustment rules work on. The "Adjust Discount" task of DiscountFlow.bpmn names this
 * class, puts the process variable "order" into the orders store, runs the rules, and reads the order back.
 */
public class DiscountAdjustmentUnit implements RuleUnitData {

    private final DataStore<Order> orders = DataSource.createStore();

    public DataStore<Order> getOrders() {
        return orders;
    }
}
