package ma.benchmark.web;
import org.glassfish.jersey.server.ResourceConfig;
import org.glassfish.jersey.servlet.ServletProperties;
import org.springframework.context.annotation.Configuration;
@Configuration
public class JerseyConfiguration extends ResourceConfig {
 public JerseyConfiguration(){
  register(CatalogResource.class);register(FailureMapper.class);register(ConstraintMapper.class);
  property(ServletProperties.FILTER_FORWARD_ON_404,true);
 }
}
