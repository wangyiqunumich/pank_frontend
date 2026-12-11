### PanKgraph eQTL and GWAS Data Sources

PanKgraph integrates expression Quantitative Trait Loci (eQTL) and Genome-Wide Association Study (GWAS) data from the following key sources:

##### eQTL Data Sources

1. **GTEx Consortium**

   The Genotype-Tissue Expression (GTEx) project provides a comprehensive atlas of genetic regulatory effects across multiple human tissues. This resource is instrumental in understanding how genetic variation influences gene expression in different tissue types. [GTEx Consortium (2020)](https://www.science.org/doi/pdf/10.1126/science.aaz1776?). 

2. **InsPIRE Consortium**

   The InsPIRE (Integrated Network and Systems Biology of Pancreatic Islet Regulation) consortium focuses on genetic variants affecting gene expression in human pancreatic islets. Their work enhances the understanding of gene regulation in pancreatic tissues, which is crucial for diabetes research. [Ana Viñuela et al. (2020)](https://www.nature.com/articles/s41467-020-18581-8.pdf?)

##### GWAS Data Source

1. **Type 1 Diabetes (T1D) GWAS**

   A comprehensive GWAS identified multiple genetic loci associated with Type 1 Diabetes, providing insights into the genetic underpinnings of the disease. [ Anna Kriebs (2021)](https://www.nature.com/articles/d42859-021-00006-1?)

These datasets collectively enable PanKgraph to offer a robust platform for exploring the genetic architecture of complex traits and diseases.

##### Acknowledgments

We extend our gratitude to Thi Hong Ha Vu and the Stephen C.J. Parker Lab for their invaluable contributions in analyzing the eQTL and GWAS datasets. Their expertise has been instrumental in advancing our understanding of the genetic architecture of complex traits and diseases.



#### Pipeline Overview

To investigate the potential shared genetic architecture between Type 1 Diabetes (T1D) and gene expression in pancreatic tissues, we employed the following analytical pipeline:

##### Data Integration

1. **GWAS Data**: Utilized T1D summary statistics from Chiou et al. (2021). 

2. **eQTL Data**:
   - **Pancreatic Islets**: Incorporated eQTL data from the InsPIRE study. 
   - **Pancreatic Tissue**: Included eQTL data from the GTEx Project (v8). 

##### Fine-Mapping

Applied the "Sum of Single Effects" (SuSiE) approach using the `susieR` package (v0.11.96) to identify independent association signals and their 95% credible sets. [oai_citation_attribution:2‡GitHub](https://github.com/stephenslab/susieR?)

- **Reference Panel**: Employed genotype data from 40,000 unrelated British individuals in the UK Biobank.

- **Region of Interest**: Focused on single nucleotide polymorphisms (SNPs) within ±250 kb of lead GWAS SNPs or eGene transcription start sites for eQTLs.

- **Filtering**:
  - **GWAS Credible Sets**: Retained sets containing lead SNPs or variants in high linkage disequilibrium (R² ≥ 0.5) with lead SNPs.
  - **eQTL Credible Sets**: No additional filtering applied.

##### Colocalization Analysis

Assessed the colocalization of GWAS and eQTL signals using the `coloc` package (v5.2.3). [oai_citation_attribution:1‡GitHub](https://github.com/chr1swallace/coloc?)

- **Criteria**: Analyzed signal pairs with lead variants located within 250 kb of each other.

- **Colocalization Threshold**: Defined colocalization as a posterior probability for shared causal variants (PPH4) exceeding 0.5.

This integrative approach enabled the identification of shared genetic factors influencing T1D susceptibility and gene expression in pancreatic tissues.

##### Acknowledgments

We extend our gratitude to Thi Hong Ha Vu and the Stephen C.J. Parker Lab for their invaluable contributions in analyzing the eQTL and GWAS datasets. Their expertise has been instrumental in advancing our understanding of the genetic architecture of complex traits and diseases.


##### Cell-cell communication (CCC)

PanKbase CCC records LIANA+ rank-aggregate predictions in non-diabetic, untreated islets. The graph contains 723 ligand–receptor relationships (561 gene-to-gene and 162 gene-to-complex), with 52,370 supporting evidence rows retaining sender/receiver cell types and donor support. These are computational predictions, not experimental confirmation of signaling.

- **Source**: [PanKbase CCC collection](https://data.pankbase.org/search/?type=AnalysisSet&annotation_category=Cell-cell+communication).
- **Upstream pipeline**: [LIANA CCC pipeline](https://github.com/kjgaulton/liana-ccc-pipeline).
- **Downstream pipeline**: [CCC evidence preparation and donor-support methods](https://pank-s3-to-share.s3.us-east-1.amazonaws.com/docs/pipelines/2026-12-08/ccc-jp-delivery-methods-20261103-29e164ef43cb.pdf).
- **License / terms**: [PanKbase policy](https://pankbase.org/policies.html).
