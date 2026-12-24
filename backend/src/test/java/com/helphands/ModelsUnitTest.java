package com.helphands;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.helphands.Models.Application;
import com.helphands.Models.HelpRequest;
import com.helphands.Models.User;
import org.junit.jupiter.api.Test;

class ModelsUnitTest {

  @Test
  void helpRequestSupportersTracksUniquePledgers() {
    HelpRequest request = new HelpRequest();
    assertEquals(0, request.getSupporters());

    request.pledgers.add(1L);
    request.pledgers.add(1L);
    request.pledgers.add(2L);
    assertEquals(2, request.getSupporters());

    request.pledgers.remove(1L);
    assertEquals(1, request.getSupporters());
  }

  @Test
  void applicationInitializesAppliedAtTimestamp() {
    Application app = new Application();
    assertNotNull(app.appliedAt);
  }

  @Test
  void userSavedIdsSupportsToggleOperations() {
    User user = new User();
    assertTrue(user.savedIds.isEmpty());

    assertTrue(user.savedIds.add("harvest-food-drive"));
    assertFalse(user.savedIds.add("harvest-food-drive"));
    assertTrue(user.savedIds.remove("harvest-food-drive"));
    assertTrue(user.savedIds.isEmpty());
  }
}
