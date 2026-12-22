package {{package}};

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Kogito generates the REST endpoint for the DMN model; this class only starts Spring Boot. */
@SpringBootApplication(scanBasePackages = {
    "{{package}}.**",        // this service
    "org.kie.kogito.**",     // Kogito runtime beans (Application, configuration, DMN glue)
    "org.kie.dmn.kogito.**", // generated DMN support
    "http*.**"               // Kogito names the generated DMN package after the model namespace (http..., https...)
})
public class DecisionsApplication {

    public static void main(String[] args) {
        SpringApplication.run(DecisionsApplication.class, args);
    }
}
