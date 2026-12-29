# THIS IS DEVLOPMENT BRANCH

# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### Local HIRN Literature QA demo

The `/hirn-literature` page implements the closed-corpus HIRN SSE contract in
`docs/FRONTEND_HANDOFF.md` from the `hirn-agent` service. It deliberately treats
an empty-reference `Complete` frame as a successful refusal, supports sources
without PMIDs or URLs, and never renders `Processing` frames or verbatim evidence.

The checked-in browser default targets the public published-literature endpoint:

```text
https://jieliulab3.dcmb.med.umich.edu/hirn-literature-api/published
```

For the local demo, `.env.local` points the browser to an SSH tunnel on port
18100. Start the tunnel and the React development server together with:

```bash
npm run start:hirn-demo
```

Then open <http://localhost:3001/hirn-literature>. Override `HIRN_SSH_HOST`,
`HIRN_LOCAL_PORT`, or `PORT` when needed.

For an immediate zero-build demo with the same live SSE behavior, run:

```bash
npm run start:hirn-standalone
```

Open <http://localhost:3002>. This is useful when the legacy Create React App
bundle is slow to compile; the integrated `/hirn-literature` implementation
remains the production handoff target.

The browser client intentionally sends no API key or authorization header. Do
not place secrets in `REACT_APP_*` variables: Create React App embeds those
values in the public JavaScript bundle. The current HIRN service has no API-key
authentication and is exposed locally only through the SSH tunnel. If a future
deployment adds authentication, put the credential in a server-side proxy.

### Conversational and Agent search demo

The local `/hirn-literature` page keeps Standard search selected by default and
adds follow-up questions below completed answers. Follow-ups are converted into
standalone contextual questions in the browser, so the HIRN backend contract is
unchanged.

Agent search uses the public orchestration endpoint:

```text
https://jieliulab3.dcmb.med.umich.edu/hirn-literature-api/agent
```

Claude Haiku plans and audits retrieval queries there, while every displayed
scientific answer is the unchanged `Complete` result from the HIRN literature
API. Agent mode runs four queries in parallel: two fact-check the main
mechanism implied by the question and two independently search for competing
mechanisms, limitations, or unresolved explanations. The best grounded raw
HIRN result for each perspective is displayed in its own section; additional
raw results remain expandable. This presents both evidence tracks without
asking Claude to synthesize a biomedical answer or implying equal evidence.
The Anthropic key and usage database stay on the server.

Run the local vNext UI with `npm start`. On `localhost` and `127.0.0.1` the
browser uses same-origin paths under `/pankgraph-vnext/api` and
`/pankgraph-vnext/access`. The CRA server proxies these to
`https://api-dev.pankgraph.org` by default. Set `PANKGRAPH_DEV_PROXY_TARGET`
to use another compatible upstream. A static local preview needs an equivalent
proxy. Deployed dev continues to call the configured dev API directly.

Optional sign-in is enabled on `dev.pankgraph.org` and `localhost` by default.
Use `http://localhost:3000` for the registered local Cognito callback.
The account page is at `/account/profile`. Set `REACT_APP_ENABLE_LOGIN=false`
to disable the entry points. Production keeps sign-in off unless explicitly
enabled. The dedicated Tech Demo never offers sign-in.

Run the integrated local page with `npm run start:hirn-demo` and open
<http://localhost:3001/hirn-literature>.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### GA4 environment configuration

GA4 uses the fixed frontend measurement IDs `G-F1RRRLLMKP` (existing) and
`G-BEWL9F8CW7` (new), configured through one Google tag loader. Only the existing
site-stage variable is required before running `npm run build`:

| Variable | dev | production |
| --- | --- | --- |
| `REACT_APP_API_GATEWAY_STAGE_NAME` | `development` | `production` |

Both IDs receive development-site analytics. With the API stage `production`,
only the existing ID `G-F1RRRLLMKP` is loaded and configured; the new dev ID is
not used. Unknown or missing stages leave analytics disabled: no GA script is
loaded and no GA events are sent.
Site detection uses the API stage, not hostname or `NODE_ENV` (a dev deployment
also runs `npm run build` in production mode). No separate GA environment variable
is needed. Rebuild and redeploy after changing the stage; changing only the static
web server's runtime environment does not modify an existing CRA build.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)


## Designer reference

The [PanKgraph designer atlas](design/pankgraph-atlas/README.md) contains 66 linked page/state snapshots and a source-backed error library. Download or clone the repository and open `design/pankgraph-atlas/START-HERE.html` to review it offline. Edit the HTML, metadata, styles or message catalog through normal Git commits; this reference does not change the running application.
