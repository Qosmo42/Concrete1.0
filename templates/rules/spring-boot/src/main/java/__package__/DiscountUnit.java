package {{package}};

import org.drools.ruleunits.api.DataSource;
import org.drools.ruleunits.api.DataStore;
import org.drools.ruleunits.api.RuleUnitData;

import {{package}}.model.Order;

/**
 * A rule unit: the data the discount rules work on. The DRL file declares {@code unit DiscountUnit;}, and Kogito
 * generates a REST endpoint for it. Each DataStore field is an entry point that holds facts.
 */
public class DiscountUnit implements RuleUnitData {

    private final DataStore<Order> orders = DataSource.createStore();

    public DataStore<Order> getOrders() {
        return orders;
    }
}
