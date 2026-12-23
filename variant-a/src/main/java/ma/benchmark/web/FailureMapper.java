package ma.benchmark.web;
import jakarta.ws.rs.ext.*;
import jakarta.ws.rs.core.*;
import ma.benchmark.service.Failure;
import java.util.Map;
@Provider public class FailureMapper implements ExceptionMapper<Failure>{
 public Response toResponse(Failure e){return Response.status(e.status).type(MediaType.APPLICATION_JSON).entity(Map.of("error",e.getMessage())).build();}
}
