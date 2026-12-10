import './index.css';
import { UI_BASE_PATH, TECH_DEMO } from './vnext/hosting';
import './styles/designTokens.css';
import './styles/messageStates.css';
import HoverDev from './vnext/HoverDev';
import AgentPage from './vnext/AgentPage';
import AgentRoute from './vnext/AgentRoute';
import AgentResultView from './vnext/ResultView';
import ConventionalRoute from './vnext/ConventionalRoute';
import { loadDevConfig, getDevConfig, isDevHost } from './vnext/runtimeConfig';
import { initializeGtag } from './utils/gtag';
import { safeLocalStorage } from './utils/safeStorage';
import { completeSignIn } from './account/authCallback';
import { PANCREATLAS_HISTORY_PATH, PROFILE_PATH } from './account/loginConfig';
import ProfilePage from './account/ProfilePage';
import ProfilePrompt from './account/ProfilePrompt';
import SessionRenewal from './account/SessionRenewal';
import PancreatlasHistoryPage from './pancreatlas/PancreatlasHistoryPage';

import React from 'react';

import ReactDOM from 'react-dom/client';
import { WebStorageStateStore } from 'oidc-client-ts';
import { AuthProvider } from 'react-oidc-context';
import { Provider } from 'react-redux';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';

import { Container } from '@mui/material';

import AgentLandingPage from './components/AgentLandingPage';
import DebugPage from './components/Debug';
import IgvPage from './components/GeDebug';
import IntermediatePage from './components/IntermediatePage';
import LandingPage from './components/LandingPage';
import MatchPage from './components/MatchPage';
import PkbFooter from './Footer/footer';
import NavBar from './NavBar';
import DocPage from './pages/DocPage';
import Ontology from './pages/Ontology';
import Pipeline from './pages/Pipeline';
import QTLDataSource from './pages/QTL_data_source';
import ReviewPage from './pages/ReviewPage';
import SkillsPage from './pages/SkillsPage';
import Tutorial from './pages/Tutorial';
import UsecasesPage from './pages/UsecasePage';
import { store } from './redux/store';
import ResultPage from './SearchResult';
import { AgentResultLayout } from './SearchResult/AgentResult';
import ResultPageNew from './SearchResult/index_new';
import ResultPageNew2 from './SearchResult/resultpage_new';
import FunctionalDataPage from './skills/FunctionalDataPage';
import GWASExplorerPage from './skills/GWASExplorerPage';
import HIRNLiteraturePage from './skills/HIRNLiteraturePage';
import QTLExplorerPage from './skills/QTLExplorerPage';
import ColocExplorerPage from './skills/ColocExplorerPage';
import ColocDetailPage from './skills/ColocDetailPage';

const isDevelopmentStage =
  (process.env.REACT_APP_API_GATEWAY_STAGE_NAME || '').toLowerCase() === 'development';

const runtimeOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://pankgraph.org';

const cognitoAuthConfig = {
  authority: process.env.REACT_APP_COGNITO_AUTHORITY || 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_yUEKWJIVn',
  client_id: process.env.REACT_APP_COGNITO_CLIENT_ID || '7anmab22h1r3968o5tinp682kj',
  redirect_uri: process.env.REACT_APP_COGNITO_REDIRECT_URI || `${runtimeOrigin}/callback`,
  response_type: 'code',
  scope: process.env.REACT_APP_COGNITO_SCOPE || 'email openid phone',
  stateStore: new WebStorageStateStore({ store: safeLocalStorage }),
  // Kept in localStorage so a sign-in lasts across tabs and browser restarts until the
  // 7-day refresh token runs out; SessionRenewal renews the 60-minute access token.
  userStore: new WebStorageStateStore({ store: safeLocalStorage }),
  onSigninCallback: completeSignIn,
};

initializeGtag();
const root = ReactDOM.createRoot(document.getElementById('root'));
loadDevConfig().then(() => root.render(
  <AuthProvider {...cognitoAuthConfig}>
    <SessionRenewal />
    <Provider store={store}>
      <Container disableGutters maxWidth={false} sx={{
        padding: 0, margin: 0, minHeight: '100vh',
        display: 'flex', flexDirection: 'column'
      }}>
        <BrowserRouter basename={UI_BASE_PATH || '/'}>
          <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            <NavBar />
            {!TECH_DEMO && <ProfilePrompt />}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              {TECH_DEMO ? <Routes>
                <Route path="/result-new2" element={<AgentResultLayout ResultView={AgentResultView} allowSearch={false} showFloatingSearchBar={false} />} />
                <Route path="*" element={<Navigate to="/result-new2" replace />} />
              </Routes> : <Routes>
                {isDevHost(window.location.hostname) && <Route path="/hoverdev" element={<HoverDev />} />}
                <Route path="/agent-vnext" element={<AgentPage />} />
                <Route path="/pipeline" element={<Pipeline />} />
                <Route path="/qtldatasource" element={<QTLDataSource />} />
                <Route path="/intermediate" element={<IntermediatePage />} />
                <Route path="/ontology" element={<Ontology />} />
                <Route path="/statistics" element={<Navigate to="/docs/statistics" replace />} />
                {/* <Route path="/api" element={<ApiPage />} /> */}
                <Route path="/tutorial" element={<Tutorial />} />
                <Route path="/result" element={<ResultPage />} />
                <Route
                  path="/result-new"
                  element={<ConventionalRoute><AgentResultLayout ResultView={ResultPageNew} allowSearch={false} /></ConventionalRoute>}
                />
                <Route
                  path="/result-new2"
                  element={<AgentRoute><AgentResultLayout ResultView={ResultPageNew2} allowSearch showFloatingSearchBar /></AgentRoute>}
                />
                <Route path="/usecases" element={<UsecasesPage />} />
                <Route path="/docs/*" element={<DocPage />} />
                <Route path="/match" element={<MatchPage />} />
                <Route path="/review/*" element={<ReviewPage />} />
                <Route path="/skills" element={<SkillsPage />} />
                <Route path="/coloc-explorer" element={getDevConfig().colocEnabled ? <ColocExplorerPage /> : <Navigate to="/skills" replace />} />
                <Route path="/coloc-explorer/:recordId" element={getDevConfig().colocEnabled ? <ColocDetailPage /> : <Navigate to="/skills" replace />} />
                <Route path="/qtl-explorer" element={<QTLExplorerPage />} />
                <Route path="/gwas-explorer" element={<GWASExplorerPage />} />
                <Route path="/functional-data" element={<FunctionalDataPage />} />
                <Route path="/hirn-literature" element={<HIRNLiteraturePage />} />
                <Route path="/agent-landing" element={<Navigate to="/" replace />} />
                <Route path="/old-landing" element={<LandingPage />} />
                <Route path={PROFILE_PATH} element={<ProfilePage />} />
                <Route path={PANCREATLAS_HISTORY_PATH} element={<PancreatlasHistoryPage />} />
                <Route path="/callback" element={<AgentLandingPage />} />
                <Route path="/" element={<AgentLandingPage />} />
                <Route
                  path="/debug"
                  element={isDevelopmentStage ? <DebugPage /> : <Navigate to="/" replace />}
                />
                <Route path="/igv" element={<IgvPage />} />
                <Route path="*" element={<AgentLandingPage />} />
              </Routes>}
            </div>
            <PkbFooter />
          </div>
        </BrowserRouter>

      </Container>
    </Provider>
  </AuthProvider>
));
