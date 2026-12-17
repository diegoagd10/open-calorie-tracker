# Connect Claude web to a test diary

Use a private Claude test account approved for the rehearsal. A workspace owner must approve a shared connector separately. Keep the test private and use a disposable OCT account with a recognizable breakfast. Never paste an OCT password, API key or bearer token into Claude.

## Set up the connector

1. Ask the operator for the exact public HTTPS origin of the [rehearsal stack](../deploy/README.md). Begin in `read` mode. The host must stay stable throughout the test. Append `/mcp` once, for example `https://oct-test.example.org/mcp`. The diary URL and `/v1/mcp` serve different purposes.
2. In Claude web, open **Customize → Connectors**, choose **+ Add** and select **Add custom connector**. Enter the URL and give the connector a distinct test name.
3. Choose **OAuth** and **Claude’s OAuth client (CIMD)**. Leave extra headers empty. If only dynamic registration is available, stop and record the limitation. OCT accepts the client metadata below.
4. Choose **Connect**. On the OCT page, confirm the expected client and destination. Try **Cancel** first. Reconnect, review **Read meals** and **Stay connected**, then sign in only on the expected OCT origin.
5. Start a private chat with this connector enabled. Ask “What did I log for breakfast today?” Compare the food and quantity to the test diary in its local time zone. The client can read food entries only.

### Identity to check

The operator can compare the request with this example. These values identify the client and its callback. Do not paste them into the chat.

```json
{
  "client_id": "https://claude.ai/oauth/mcp-oauth-client-metadata",
  "redirect_uri": "https://claude.ai/api/mcp/auth_callback",
  "token_endpoint_auth_method": "none"
}
```

The public client uses PKCE S256. Reject a different callback, a missing code challenge or an unexpected issuer. Never save a redirect URL containing a code.

## Change permissions or remove access

In `append` mode, reconnect to the same URL. Leave **Log food** unchecked for a read-only test. To add food, reconnect again, review the replacement warning, enable **Log food** and confirm the action in Claude. Check the entry in OCT before trying again.

In `granular` mode you don't need to reconnect. Open **Settings → Connected apps** and turn Claude's tools on or off. Claude gets the change on its next request. A connection made before tool switches existed can only use the tools it was first approved for, so reconnect it once to turn on others.

In OCT, open **Settings → Connected apps** and disconnect Claude. Verify access has stopped, then remove the private test connector from Claude. If the host changed or the installation is stale, revoke the previous approval before adding the replacement.

Use the [verification recipe](../.claude/skills/verify-open-calorie-tracker/features/claude.md) for the two-account test and cleanup. See [Claude’s connector instructions](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) for account permissions and menu changes.
