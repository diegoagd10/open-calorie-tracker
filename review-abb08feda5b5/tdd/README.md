# Access policy tests

The first commit added the policy tests and the MCP matrix. The unit tests failed because the two policy functions did not exist. The old MCP implementation already honored its grant requirements. The four HTTP cases passed on the base implementation and protect that behavior during the refactor.

The working tree then implemented the new policy. The same six tests passed. For a separate negative control, replacing the all-scopes check with a match on any scope broke both the unit test and the HTTP test for a missing serving-size grant. The original all-scopes check was restored before the final verification.

The logs include commit and test blob hashes. The targeted run selects six cases. Coverage runs the whole API suite separately.
