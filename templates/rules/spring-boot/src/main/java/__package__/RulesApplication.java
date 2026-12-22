package {{package}};

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Kogito generates the REST endpoints for the rule units; this class only starts Spring Boot. */
@SpringBootApplication(scanBasePackages = {
    "{{package}}.**",    // this service, including the generated rule unit REST resources
    "org.kie.kogito.**"  // Kogito runtime beans (Application, rule unit configuration)
})
public class RulesApplication {

    public static void main(String[] args) {
        SpringApplication.run(RulesApplication.class, args);
    }
}
