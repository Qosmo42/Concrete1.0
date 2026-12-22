package {{package}};

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.rulesninja.rules.engine.adaptors.DecisionModelAdaptor;
import com.rulesninja.rules.engine.adaptors.RuleEngineAdaptor;
import com.rulesninja.rules.engine.adaptors.model.DecisionModelResults;
import com.rulesninja.rules.engine.adaptors.model.DecisionResult;
import com.rulesninja.rules.engine.adaptors.model.RuleResults;

import {{package}}.model.Order;

/**
 * Prices an order in two steps.
 *
 * 1. DMN (BaseDiscount.dmn) decides the base discount from the customer tier and the order amount, and this class
 *    copies it onto the order. The DMN runs first, in Java, because a BPMN business rule task cannot call DMN in a
 *    plain embedded engine (that needs the Kogito runtime; see the Kogito variants of this project).
 * 2. The BPMN ruleflow (DiscountFlow.bpmn) runs the DRL rules: the "loyalty-bonus" group, a gateway that checks
 *    the discount against the cap, and when it is over, the "discount-cap" group.
 *
 * The order is updated in place; the returned results list the rules that fired, in order.
 */
public class DiscountFlow {

    private static final Logger logger = LoggerFactory.getLogger(DiscountFlow.class);

    /** Prefixes of the keys in application.properties */
    public static final String DECISION_MODEL_NAME = "{{name}}-decisions";
    public static final String RULESET_NAME = "{{name}}-ruleflow";

    private final DecisionModelAdaptor decisions = new DecisionModelAdaptor();
    private final RuleEngineAdaptor rules = new RuleEngineAdaptor();

    public RuleResults price(Order order) throws Exception {

        applyBaseDiscount(order);

        // The ruleflow drives the rules: the adaptor starts the process and does not fire them separately
        RuleResults results = rules.execute(RULESET_NAME, Map.of("order", order));
        logger.debug("Priced {} with rules {}", order, results.getRulesFired());
        return results;
    }

    private void applyBaseDiscount(Order order) throws Exception {

        DecisionModelResults results = decisions.execute(DECISION_MODEL_NAME, Map.of("Order", orderInput(order)));
        if (results.hasErrors()) {
            throw new IllegalStateException("Base Discount decision failed: " + results.getMessages());
        }

        for (DecisionResult decision : results.getResults()) {
            if ("Base Discount Percent".equals(decision.getDecision())) {
                BigDecimal percent = (BigDecimal) decision.getResult();
                order.setDiscountPercent(percent.doubleValue());
                order.addReason("Base discount from the decision table: " + percent + "%");
            }
        }
    }

    /**
     * The DMN input type tOrder. In embedded mode DMN reads Maps: build one from exactly the fields the model
     * declares, and pass enums by name, because FEEL compares an enum constant with a string and they never match.
     */
    static Map<String, Object> orderInput(Order order) {
        Map<String, Object> customer = new HashMap<>();
        customer.put("tier", order.getCustomer().getTier().name());
        customer.put("yearsActive", order.getCustomer().getYearsActive());

        Map<String, Object> input = new HashMap<>();
        input.put("customer", customer);
        input.put("amount", order.getAmount());
        return input;
    }
}
