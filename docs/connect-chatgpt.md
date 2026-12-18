# Connect ChatGPT web to a test diary

Use an approved ChatGPT Business or Enterprise/Edu test workspace. In Business, an admin or owner sets up the test. In Enterprise/Edu, ask the workspace administrator for permission to create plugins with MCP servers. Check the workspace name before continuing. Keep this installation private.

## Install a private plugin

1. Get the public HTTPS origin of the [dedicated rehearsal host](../deploy/README.md) from the operator. Start with a synthetic OCT account in `read` mode and a known breakfast. The host must stay stable throughout the test.
2. In ChatGPT web open **Plugins**, choose **+** and select **Add custom MCP server**. Name the plugin after the test environment. Describe it as a private meal diary test.
3. Choose a public server URL and enter the exact origin followed by `/mcp`, for example `https://oct-test.example.org/mcp`. Do not enter the diary URL, `/v1/mcp` or a path ending in a slash.
4. Select OAuth with client metadata discovery (CIMD). Check the callback shown in the setup panel against the value below. Stop on a mismatch or a request for a static client secret. The operator should check discovery and the allowed metadata endpoints before retrying.
5. Review the access warning and create the test plugin. Leave it unpublished. Choose **Connect**. Check the client name, destination and requested permissions on the OCT origin. Try **Cancel** first. Reconnect, accept meal reading and enable **Stay connected** to test renewal. Enter the synthetic owner’s credentials only on the expected OCT page.
6. In a new private chat, select the plugin and ask “What did I log for breakfast today?” Compare the answer with the owner’s diary. The two read tools are `get_meals` and `get_food_entry`.

### Callback and client identity

The operator checks this profile against the request. A different callback, including a different path on the same host, requires investigation.

```json
{
  "client_id": "https://chatgpt.com/oauth/client.json",
  "redirect_uri": "https://chatgpt.com/connector_platform_oauth_redirect",
  "token_endpoint_auth_method": "private_key_jwt"
}
```

OCT returns `iss` with the exact issuer URL ending in `/api/auth`. The token endpoint verifies a signed RS256 assertion using the public keys at `https://chatgpt.com/oauth/jwks.json`. Check success or failure only. Never copy an assertion, password, key, authorization URL or callback query into a chat or screenshot.

## Change permissions or disconnect

After the operator enables `append`, reconnect to the same resource. **Log food** starts unchecked. To test writing, explicitly enable it and confirm one entry in ChatGPT. If the tool list is stale, refresh it in workspace settings after reauthorization. Check the diary before retrying an action.

In `granular` mode you don't need to reconnect. Open **Settings → Connected apps** and turn ChatGPT's tools on or off. ChatGPT gets the change on its next request. Settings alone decides the tools, so the app can't narrow itself below what Settings allows.

In OCT open **Settings → Connected apps** and disconnect ChatGPT. Verify that access stops. Remove the private test plugin from the workspace. A rotated temporary URL requires a new installation and approval.

Run `pnpm verify chatgpt` for the local diary check. For a [hosted rehearsal](rehearsals.md), compare a converted owner and a new owner with distinct synthetic breakfasts. Check that a cancellation leaves no grant, a retry with the same request ID adds nothing, and revocation blocks both access and renewal. Remove the private installation and return the host to `off`. See [ChatGPT workspace permissions](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [the custom MCP server setup guide](https://developers.openai.com/plugins/deploy/connect-chatgpt).
