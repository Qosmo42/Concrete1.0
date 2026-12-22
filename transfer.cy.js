describe('Transfer form on a narrow screen', () => {
  beforeEach(() => {
    cy.request('POST', '/api/reset');
    cy.viewport(375, 812);
    cy.visit('/');
  });

  it('preserves entered details when switching to French and renders the receipt', () => {
    cy.get('#recipient').type('Amina');
    cy.get('#amount').type('5000');
    cy.get('#reference').type('TX-001');
    cy.get('#lang').click();
    cy.get('html').should('have.attr', 'lang', 'fr');
    cy.get('#submit').should('contain.text', 'Simuler le virement').click();
    cy.get('#result').should('contain.text', 'Virement accepté.')
      .and('contain.text', 'TX-001').and('contain.text', '5000 XAF');
  });

  it('rejects an amount above the ceiling and accepts the corrected maximum', () => {
    cy.get('#recipient').type('Amina');
    cy.get('#reference').type('TX-002');
    cy.get('#amount').type('50001');
    cy.get('#submit').click();
    cy.get('#amount').should('match', ':invalid')
      .then(input => expect(input[0].validity.rangeOverflow).to.equal(true));
    cy.get('#amount').clear().type('50000');
    cy.get('#submit').click();
    cy.get('#result').should('contain.text', 'Transfer accepted.')
      .and('contain.text', 'TX-002').and('contain.text', '50000 XAF');
  });
});
