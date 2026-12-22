package {{package}};

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Kogito generates the REST endpoints for the process, the decision and the rule unit; this class only starts Spring Boot. */
@SpringBootApplication(scanBasePackages = {
    "{{package}}.**",        // this service, including the generated process, rule unit and REST resources
    "org.kie.kogito.**",     // Kogito runtime beans (Application, process, rule unit and DMN configuration)
    "org.kie.dmn.kogito.**", // generated DMN support
    "http*.**"               // Kogito names the generated DMN package after the model namespace (http..., https...)
})
public class RuleflowApplication {

    public static void main(String[] args) {
        SpringApplication.run(RuleflowApplication.class, args);
    }
}
