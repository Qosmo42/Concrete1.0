package {{package}};

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.rulesninja.rules.engine.adaptors.RuleEngineAdaptor;
import com.rulesninja.rules.engine.adaptors.model.RuleResults;

import {{package}}.model.Order;

/**
 * Applies the discount rules to an order. The adaptor reads the rule set's configuration from application.properties
 * (the keys that start with RULESET_NAME), creates the KIE session, inserts the facts and fires the rules.
 */
public class DiscountRules extends RuleEngineAdaptor {

    private static final Logger logger = LoggerFactory.getLogger(DiscountRules.class);

    /** The prefix of this rule set's keys in application.properties. */
    public static final String RULESET_NAME = "{{name}}";

    /** Runs the rules against the order; the order is updated in place. */
    public RuleResults applyDiscount(Order order) throws Exception {
        logger.debug("Applying discount rules to {}", order);
        RuleResults results = execute(RULESET_NAME, Map.of("order", order));
        logger.debug("Fired {} rule(s): {}", results.getFiredRuleCount(), results.getRulesFired());
        return results;
    }
}
