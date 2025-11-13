/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import { Suspense, useEffect } from 'react';
import { hot } from 'react-hot-loader/root';
import {
  BrowserRouter as Router,
  Switch,
  Route,
  useLocation,
} from 'react-router-dom';
import { bindActionCreators } from 'redux';
import { css } from '@superset-ui/core';
import { Layout, Loading } from '@superset-ui/core/components';
import { ErrorBoundary } from 'src/components';
import Menu from 'src/features/home/Menu';
import getBootstrapData, { applicationRoot } from 'src/utils/getBootstrapData';
import ToastContainer from 'src/components/MessageToasts/ToastContainer';
import setupApp from 'src/setup/setupApp';
import setupPlugins from 'src/setup/setupPlugins';
import { setupAGGridModules } from 'src/setup/setupAGGridModules';
import { routes, isFrontendRoute } from 'src/views/routes';
import { Logger, LOG_ACTIONS_SPA_NAVIGATION } from 'src/logger/LogUtils';
import setupExtensions from 'src/setup/setupExtensions';
import { logEvent } from 'src/logger/actions';
import { store } from 'src/views/store';
import { RootContextProviders } from './RootContextProviders';
import { ScrollToTop } from './ScrollToTop';

setupApp();
setupPlugins();
setupExtensions();
setupAGGridModules();

const bootstrapData = getBootstrapData();

let lastLocationPathname: string;

const boundActions = bindActionCreators({ logEvent }, store.dispatch);

const LocationPathnameLogger = () => {
  const location = useLocation();
  useEffect(() => {
    // This will log client side route changes for single page app user navigation
    boundActions.logEvent(LOG_ACTIONS_SPA_NAVIGATION, {
      path: location.pathname,
    });
    // reset performance logger timer start point to avoid soft navigation
    // cause dashboard perf measurement problem
    if (lastLocationPathname && lastLocationPathname !== location.pathname) {
      Logger.markTimeOrigin();
    }
    lastLocationPathname = location.pathname;
  }, [location.pathname]);
  return <></>;
};

window.addEventListener("message", (event) => {
  // Verify origin for security
  if (event.origin !== "http://localhost:3000") return; 

  if (event.data?.action === "removeHeader") {
    const header = document.querySelector(".superset-87g6iv");
    if (header) {
      header.remove();
      console.log("Header removed successfully");
    }
    return;
  }

  if (event.data?.action === "applySQLFilter") {
  const sqlFilter = event.data?.sqlFilter;
  if (!sqlFilter) {
    console.warn("No SQL filter provided");
    if (event.source) {
      event.source.postMessage({
        action: "sqlFilterApplied",
        success: false,
        error: "No SQL filter provided"
      }, { targetOrigin: event.origin });
    }
    return;
  }

  console.log("Applying SQL filter:", sqlFilter);
  
  // Function to click the source element first
  const clickSourceElement = () => {
    try {
      const sourceElement = document.querySelector<HTMLElement>('div[data-test="dnd-labels-container"]');
      if (sourceElement) {
        sourceElement.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true, view: window })
        );
        console.log("Source element clicked successfully");
        return true;
      } else {
        console.error("Source element not found");
        return false;
      }
    } catch (error) {
      console.error("Error clicking source element:", error);
      return false;
    }
  };

  // Function to set Ace editor value using the proper API
  const setAceEditorValue = (sqlFilter: string) => {
    try {
      // First try to find the ace editor instance in the global scope
      if (typeof window !== 'undefined' && (window as any).ace) {
        const aceEditor = (window as any).ace.edit(document.querySelector('.ace_editor'));
        if (aceEditor) {
          // Clear existing content and set new content
          aceEditor.setValue('', -1); // Clear first
          aceEditor.setValue(sqlFilter, -1); // -1 moves cursor to start, 1 to end
          console.log("SQL set via Ace API");
          return true;
        }
      }

      // Fallback: Try to trigger input events on textarea if it exists
      const textarea = document.querySelector('textarea[data-test*="sql"], textarea[name*="sql"], .ace_text-input');
      if (textarea) {
        (textarea as HTMLTextAreaElement).value = ''; // Clear first
        (textarea as HTMLTextAreaElement).value = sqlFilter;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.dispatchEvent(new Event('change', { bubbles: true }));
        console.log("SQL set via textarea fallback");
        return true;
      }

      // Final fallback: Direct DOM manipulation
      return setAceContentDirectly(sqlFilter);
      
    } catch (error) {
      console.error("Error setting Ace editor value:", error);
      return false;
    }
  };

  // Direct DOM manipulation as last resort - REPLACE content instead of append
  const setAceContentDirectly = (sqlFilter: string) => {
    try {
      const aceContent = document.querySelector('.ace_content');
      if (!aceContent) {
        console.error("Ace editor content area not found");
        return false;
      }

      const textLayer = aceContent.querySelector('.ace_text-layer') as HTMLElement;
      if (!textLayer) {
        console.error("Ace text layer not found");
        return false;
      }

      // CLEAR ALL existing content first
      textLayer.innerHTML = '';

      // Create new content
      const lines = sqlFilter.split('\n');
      let topOffset = 0;
      const lineHeight = 14;

      lines.forEach((line) => {
        const lineGroup = document.createElement('div');
        lineGroup.className = 'ace_line_group';
        lineGroup.style.cssText = `height: ${lineHeight}px; top: ${topOffset}px;`;

        const aceLine = document.createElement('div');
        aceLine.className = 'ace_line';
        aceLine.style.height = `${lineHeight}px`;
        
        // Basic syntax highlighting
        const highlightedLine = line
          .replace(/\b(CASE|WHEN|THEN|ELSE|END|SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL)\b/gi, '<span class="ace_keyword">$1</span>')
          .replace(/[=<>+\-*/]/g, '<span class="ace_keyword ace_operator">$&</span>')
          .replace(/\b\d+\b/g, '<span class="ace_constant ace_numeric">$&</span>')
          .replace(/'([^']*)'/g, '<span class="ace_string">\'$1\'</span>');

        aceLine.innerHTML = highlightedLine || '&nbsp;'; // Ensure empty lines have content
        lineGroup.appendChild(aceLine);
        textLayer.appendChild(lineGroup);

        topOffset += lineHeight;
      });

      textLayer.style.height = `${topOffset}px`;
      console.log("SQL filter applied via direct DOM manipulation (content replaced)");
      return true;
    } catch (error) {
      console.error("Error with direct DOM manipulation:", error);
      return false;
    }
  };

  // Function to click button with retry logic and force enable
  const clickButtonWithRetry = async (selector: string, buttonName: string, maxRetries = 3) => {
    for (let i = 0; i < maxRetries; i++) {
      try {
        const button = document.querySelector(selector) as HTMLButtonElement;
        if (button) {
          // Force enable the button
          button.disabled = false;
          button.removeAttribute('disabled');
          
          button.click();
          console.log(`${buttonName} button clicked (attempt ${i + 1})`);
          return true;
        }
        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (error) {
        console.error(`Error clicking ${buttonName} button (attempt ${i + 1}):`, error);
      }
    }
    console.error(`${buttonName} button not found or not clickable after ${maxRetries} attempts`);
    return false;
  };

  // Main execution sequence
  const executeSequence = async () => {
    try {
      console.log("Starting SQL filter application sequence...");

      // Step 1: Click the source element first
      console.log("Step 1: Clicking source element...");
      const sourceClicked = clickSourceElement();
      if (!sourceClicked) {
        throw new Error("Failed to click source element");
      }

      // Wait a moment for the editor to be ready
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Step 2: Apply SQL filter (replacing existing content)
      console.log("Step 2: Setting SQL filter content (replacing existing)...");
      const sqlApplied = setAceEditorValue(sqlFilter);
      if (!sqlApplied) {
        throw new Error("Failed to apply SQL filter to editor");
      }

      // Step 3: Click Save button
      console.log("Step 3: Clicking Save button...");
      await new Promise(resolve => setTimeout(resolve, 800));
      const saveClicked = await clickButtonWithRetry('button[data-test="ColumnEdit#save"]', 'Save');
      if (!saveClicked) {
        throw new Error("Failed to click Save button");
      }

      // Step 4: Click Update Chart button
      console.log("Step 4: Clicking Update Chart button...");
      await new Promise(resolve => setTimeout(resolve, 1500));
      const updateClicked = await clickButtonWithRetry('button[data-test="run-query-button"]', 'Update Chart');
      if (!updateClicked) {
        throw new Error("Failed to click Update Chart button");
      }

      console.log("SQL filter application sequence completed successfully!");
      
      // Send success message
      if (event.source) {
        event.source.postMessage({
          action: "sqlFilterApplied",
          success: true,
          message: "SQL filter applied and chart updated successfully"
        }, { targetOrigin: event.origin });
      }

    } catch (error) {
      console.error("Error in SQL filter sequence:", error);
      
      // Send error message
      if (event.source) {
        event.source.postMessage({
          action: "sqlFilterApplied",
          success: false,
          error: (error as Error).message
        }, { targetOrigin: event.origin });
      }
    }
  };

  // Execute the sequence
  executeSequence();
  return;
}
});



const App = () => (
  <Router basename={applicationRoot()}>
    <ScrollToTop />
    <LocationPathnameLogger />
    <RootContextProviders>
      <Menu
        data={bootstrapData.common.menu_data}
        isFrontendRoute={isFrontendRoute}
      />
      <Switch>
        {routes.map(({ path, Component, props = {}, Fallback = Loading }) => (
          <Route path={path} key={path}>
            <Suspense fallback={<Fallback />}>
              <Layout>
                <Layout.Content
                  css={css`
                    display: flex;
                    flex-direction: column;
                  `}
                >
                  <ErrorBoundary
                    css={css`
                      margin: 16px;
                    `}
                  >
                    <Component user={bootstrapData.user} {...props} />
                  </ErrorBoundary>
                </Layout.Content>
              </Layout>
            </Suspense>
          </Route>
        ))}
      </Switch>
      <ToastContainer />
    </RootContextProviders>
  </Router>
);

export default hot(App);
