package com.helphands;

import com.fasterxml.jackson.databind.*;
import com.helphands.Models.*;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.*;
import org.springframework.web.filter.OncePerRequestFilter;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
public class HelpHandsApplication {
  public static void main(String[] args) { SpringApplication.run(HelpHandsApplication.class, args); }

  @Bean BCryptPasswordEncoder encoder() { return new BCryptPasswordEncoder(); }

  @Bean SecurityFilterChain chain(HttpSecurity http, Repos.Users users) throws Exception {
    var tokenFilter = new OncePerRequestFilter() {
      protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain next)
          throws ServletException, IOException {
        String h = req.getHeader("Authorization");
        if (h != null && h.startsWith("Bearer "))
          users.findByToken(h.substring(7)).ifPresent(u -> SecurityContextHolder.getContext().setAuthentication(
              new UsernamePasswordAuthenticationToken(u.id, null,
                  List.of(new SimpleGrantedAuthority("ROLE_" + u.role)))));
        next.doFilter(req, res);
      }
    };
    return http.csrf(c -> c.disable()).cors(Customizer.withDefaults())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(a -> a
            .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/auth/logout", "/api/auth/change-password").authenticated()
            .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/help-requests/mine").authenticated()
            .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/contact").permitAll()
            .requestMatchers("/api/auth/**", "/error").permitAll()
            .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/health", "/api/opportunities", "/api/opportunities/*", "/api/help-requests", "/api/help-requests/*").permitAll()
            .requestMatchers("/api/admin/**").hasRole("admin")
            .anyRequest().authenticated())
        .addFilterBefore(tokenFilter, UsernamePasswordAuthenticationFilter.class)
        .build();
  }

  @Bean CorsConfigurationSource corsConfigurationSource(
      @Value("${app.cors.allowed-origins:http://localhost:5173}") String allowedOrigins) {
    var c = new CorsConfiguration();
    c.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
        .map(String::trim)
        .filter(s -> !s.isEmpty())
        .toList());
    c.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE"));
    c.setAllowedHeaders(List.of("*"));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", c);
    return source;
  }

  @Bean CommandLineRunner seed(Repos.Opportunities opps, Repos.Users users, BCryptPasswordEncoder enc,
      ObjectMapper om, @Value("${app.admin.email}") String email, @Value("${app.admin.password}") String pw) {
    return args -> {
      if (opps.count() == 0)
        for (JsonNode n : om.readTree(getClass().getResourceAsStream("/opportunities.json"))) {
          var o = new Opportunity();
          o.id = n.get("id").asText();
          o.availableSlots = n.get("availableSlots").asInt();
          o.json = n.toString();
          opps.save(o);
        }
      if (!pw.isBlank() && users.findByEmail(email).isEmpty()) {
        var u = new User();
        u.name = "Admin"; u.email = email; u.role = "admin"; u.password = enc.encode(pw);
        users.save(u);
      }
    };
  }
}
