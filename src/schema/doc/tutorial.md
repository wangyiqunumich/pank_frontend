### PanKgraph Tutorial

Welcome to **PanKgraph**, a question-driven data portal for exploring Type 1 Diabetes (T1D) and pancreas biology with human-language search. PanKgraph uses the **PanKagent** LLM agent to interpret your question, retrieve relevant knowledge graph evidence, and present an answer with provenance from PanKbase and external resources.

This tutorial walks through the latest workflow: ask a question, review the agent's query plan, confirm the analysis, and explore the final evidence-backed result. It also introduces the Tools landing page for experienced users who want faster access to configurable data queries.

#### Step 1: Ask a Human-Language Question

Start on the PanKgraph landing page. Type a question about T1D or pancreas biology directly into the chat box, then press **Enter** or click **Search**.

You can ask your own question, such as:

- *For ADCY3, does the T1D-associated GWAS signal rs13393590 colocalize with ADCY3 molecular QTL evidence?*
- *Which genes are linked to T1D risk through pancreatic islet QTL evidence?*
- *What evidence connects a gene, variant, pathway, or cell type to T1D?*

To follow the example in the screenshots, open **Explore QTL** and select the question about **ADCY3** and **rs13393590**. This fills the question box. Press **Enter** or click **Search** to submit it.

![The Explore QTL menu on the PanKgraph landing page, with the ADCY3 and rs13393590 example question.](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/tut/dev-2026-12-11/landing-233c47df6dc0.png)

#### Step 2: Wait for the Agent to Build a Plan

After you submit the question, PanKagent interprets the request and searches the knowledge graph for the entities, relationships, and source evidence needed to answer it.

Wait for the **Confirm Query & Execution Steps** page to appear, then review the plan.

#### Step 3: Review the Plan and Explore the Graph

On the plan confirmation page, you can review how PanKagent understood your question and what steps it proposes to run. The page shows:

- **Original Query**: the question you submitted.
- **Agent interpretation**: how the agent understood your question.
- **Proposed Execution**: the KG lookups and analysis steps the agent plans to run.
- **Interactive graph viewer**: a preview of the KG query result found by the agent.

You can already explore the graph viewer before running the final analysis. Use it to inspect the entities and relationships that PanKagent found, zoom in or out, open the legend, and confirm that the retrieved graph context matches your question.

If the plan needs adjustment, use the chat box in the **Refine The Plan** panel to revise it. For example, you can ask the agent to add a gene, remove an evidence type, focus on QTL evidence, or include literature retrieval. If the plan looks correct, click **Run These Steps** to continue.

![Plan for the ADCY3 question, showing the agent’s interpretation, proposed execution and graph preview.](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/tut/dev-2026-12-11/plan-512a165788bf.png)

#### Step 4: Wait for the Final Analysis

After you confirm the plan, PanKagent runs the selected graph queries and analyzes the raw results from different resources.

The result page shows progress while the agent prepares the answer. When the **Agent overview** is ready, you can read the summary and inspect the supporting records.

#### Step 5: Explore the Final Result

The result page presents the final answer to your question, the supporting tables, the interactive graph, and provenance links.

In the ADCY3 example, the comparison table reports the shared-signal probability (PP.H4). The answer distinguishes the queried SNP from the lead GWAS variant. Check the literature panels for their own availability and the graph records for evidence supporting the answer.

Result page sections can include:

- **Agent overview**: a concise answer based on the retrieved graph evidence.
- **Evidence tables**: structured records used in the answer, with options such as download and full-screen viewing.
- **Interactive graph viewer**: the KG context used to support the answer.
- **References**: supporting publications when available. In the example shown, the graph answer and evidence table were available while both literature services reported that they were unavailable.
- **QTL Browser**: when a result includes a supported QTL signal, select this tab in the visualization area to explore its credible set.
- **PanKbase Links**: direct links back to relevant PanKbase records.
- **External Links**: provenance links to outside databases and resources.
- **Follow Up**: related questions you can ask next.

Use the references and links to trace the answer back to PanKbase and external sources. These sources let you verify the agent’s answer against the underlying graph evidence.

![The Agent overview and supporting evidence for the ADCY3 colocalization question.](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/tut/dev-2026-12-11/result-fb1f532c83df.png)

#### Step 6: Use Tools for Direct Queries

PanKgraph also includes a **Tools** landing page for experienced users who want direct, configurable access to key resources without going through the full human-language question workflow.

The Tools page is designed for efficiency. Instead of asking a broad question and waiting for the agent to build a plan, you can launch a focused tool, configure the query inputs, and jump directly into structured results.

Available tools include:

- **QTL Explorer Tool**: configure gene- and SNP-based QTL lookups and proceed to structured PanKgraph QTL results.
- **GWAS Explorer Tool**: explore SNP-level GWAS evidence for T1D-focused cohorts and jump to result context in PanKgraph.
- **Coloc Explorer**: open a recorded GWAS–QTL comparison to inspect the colocalization probabilities, credible-set members and sources.
- **Pancreatic Islet Functional Data Tool**: quickly access HIPP pancreatic islet function data with interactive filtering and visualization.

![The Tools page with QTL, GWAS, colocalization and pancreatic islet function tools.](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/tut/dev-2026-12-11/tools-bdd54e8c0f2c.png)

#### Step 7: Explore Pancreatic Islet Function Data

The **Pancreatic Islet Functional Data Tool** gives quick access to HIPP pancreatic islet function data. You can filter donors and biological contexts, view functional feature plots, explore trait distributions, and review tool-level context about the data source.

This tool also includes an agent-assisted interpretation action. Click **“Ask the agent to interpret this plot”** to have PanKagent explain the selected plot, summarize the observed patterns, and relate them to the available metadata and evidence.

![A pancreatic islet function plot, cohort controls and the button to ask the agent to interpret the plot.](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/tut/dev-2026-12-11/functional-7e3f5817d2a8.png)

#### Tips for Best Results

- Ask specific questions when possible, including gene symbols, variant IDs, evidence types, or biological contexts.
- Use the plan confirmation page to check whether PanKagent understood your intent before running the final analysis.
- Revise the plan if the first interpretation is too broad, too narrow, or missing an evidence type.
- Use references, PanKbase links, and external links to verify provenance and continue deeper analysis.
- Use the Tools page when you already know the resource or query type you want to explore.

PanKgraph helps researchers move from human-language questions to knowledge graph evidence, interpretable results, and traceable provenance for T1D and pancreas biology research.
