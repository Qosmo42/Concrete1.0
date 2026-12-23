package ma.benchmark.web;
import jakarta.ws.rs.ext.*;
import jakarta.ws.rs.core.*;
import org.springframework.dao.DataIntegrityViolationException;
import java.util.Map;
@Provider public class ConstraintMapper implements ExceptionMapper<DataIntegrityViolationException>{
 public Response toResponse(DataIntegrityViolationException e){return Response.status(409).type(MediaType.APPLICATION_JSON).entity(Map.of("error","Contrainte de base de données")).build();}
}
