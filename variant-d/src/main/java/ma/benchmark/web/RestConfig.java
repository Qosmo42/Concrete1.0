package ma.benchmark.web;
import ma.benchmark.domain.*;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.rest.core.config.RepositoryRestConfiguration;
import org.springframework.data.rest.webmvc.config.RepositoryRestConfigurer;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
@Configuration public class RestConfig implements RepositoryRestConfigurer{
 @Override public void configureRepositoryRestConfiguration(RepositoryRestConfiguration c,CorsRegistry cors){
  c.exposeIdsFor(Category.class,Item.class); c.setReturnBodyOnCreate(true);c.setReturnBodyOnUpdate(true);
 }
}
