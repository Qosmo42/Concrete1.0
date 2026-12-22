package {{package}};

import java.math.BigDecimal;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.rulesninja.rules.engine.adaptors.DecisionModelAdaptor;
import com.rulesninja.rules.engine.adaptors.model.DecisionModelResults;
import com.rulesninja.rules.engine.adaptors.model.DecisionResult;

/**
 * Evaluates the Discount decision model. The adaptor reads the model's configuration from application.properties
 * (the keys that start with DECISION_MODEL_NAME), puts the inputs in a DMN context and evaluates every decision.
 */
public class DiscountDecisions extends DecisionModelAdaptor {

    private static final Logger logger = LoggerFactory.getLogger(DiscountDecisions.class);

    /** The prefix of this decision model's keys in application.properties. */
    public static final String DECISION_MODEL_NAME = "{{name}}";

    /** The outcome of the Discount model. */
    public record Discount(BigDecimal percent, BigDecimal finalAmount) { }

    /** Evaluates the decisions for a customer tier ("STANDARD", "SILVER" or "GOLD") and an order amount. */
    public Discount decide(String customerTier, double orderAmount) throws Exception {
        // The input names are the DMN input data names, spaces included
        Map<String, Object> inputs = Map.of("Customer Tier", customerTier, "Order Amount", BigDecimal.valueOf(orderAmount));

        DecisionModelResults results = execute(DECISION_MODEL_NAME, inputs);
        if (results.hasErrors()) {
            throw new IllegalArgumentException("Decision model reported errors: " + results.getMessages());
        }
        logger.debug("Decisions: {}", results.getResults());

        return new Discount(number(results, "Discount Percent"), number(results, "Final Amount"));
    }

    private static BigDecimal number(DecisionModelResults results, String decision) {
        for (DecisionResult result : results.getResults()) {
            if (decision.equals(result.getDecision())) {
                return (BigDecimal) result.getResult();
            }
        }
        throw new IllegalStateException("The model produced no decision named " + decision);
    }
}
