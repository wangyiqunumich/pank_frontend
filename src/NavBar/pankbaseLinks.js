export const pankbaseBase = (process.env.REACT_APP_PANKBASE_LINK || 'https://pankbase.org').replace(/[\\/]:\d+(?=\/|$)/, '').replace(/\/+$/, '');

export const fundingLink = process.env.REACT_APP_API_GATEWAY_STAGE_NAME === 'development'
  ? 'https://dev.pankbase.org/funding.html'
  : 'https://pankbase.org/funding.html';

export const integratedCellBrowserLink = process.env.REACT_APP_API_GATEWAY_STAGE_NAME === 'development'
  ? 'https://dev.pankbase.org/single-cell.html'
  : 'https://pankbase.org/single-cell.html';

export const dataLibraryLink = process.env.REACT_APP_DATA_LIB_LINK || 'https://data.pankbase.org';

export const menuSections = [
  {
    label: 'Data',
    subMenuItems: [
      { label: 'Donor Summary', href: `${pankbaseBase}/donors.html` },
      { label: 'Data Library', href: dataLibraryLink },
      { label: 'APIs', href: `${pankbaseBase}/apis.html` },
    ],
  },
  {
    label: 'Resources',
    subMenuItems: [
      { label: 'Integrated Cell Browser', href: integratedCellBrowserLink },
      { label: 'Genome Browser', href: `${pankbaseBase}/atacseq.html` },
      { label: 'Differential Gene Expression Browser', href: `${pankbaseBase}/diff-exp.html` },
      { label: 'Gene Browser', href: `${pankbaseBase}/gene.html` },
      { label: 'Functional Browser', href: `${pankbaseBase}/functional.html` },
      { label: 'Cell State Browser', href: `${pankbaseBase}/cell-states.html` },
      { label: 'MCP Server', href: `${pankbaseBase}/mcp-server.html` },
      { label: 'PCA Explorer', href: `${pankbaseBase}/pca-explorer.html` },
      { label: 'Analytical Library', href: `${pankbaseBase}/analytical-library.html` },
      { label: 'Data and Metadata Standards', href: `${pankbaseBase}/metadata-data-standards.html` },
      { label: 'Tools | Pipelines', href: `${pankbaseBase}/tools-pipelines.html` },
      { label: 'Publications', href: `${pankbaseBase}/publications.html` },
    ],
  },
  {
    label: 'About',
    subMenuItems: [
      { label: 'PanKbase Program', href: `${pankbaseBase}/projects.html` },
      { label: 'People', href: `${pankbaseBase}/people.html` },
      { label: 'Policies', href: `${pankbaseBase}/policies.html` },
      { label: 'Related Programs', href: `${pankbaseBase}/programs.html` },
      { label: 'Collaborate', href: `${pankbaseBase}/collaborate.html` },
      { label: 'Funding Opportunities', href: `${pankbaseBase}/funding.html` },
    ],
  },
  {
    label: 'Help',
    subMenuItems: [
      { label: 'Contact | Feedback', href: `${pankbaseBase}/contact.html` },
      { label: 'Tutorials', href: `${pankbaseBase}/tutorials.html` },
      { label: 'GitHub', href: 'https://github.com/PanKbase' },
      { label: 'News', href: `${pankbaseBase}/news.html` },
    ],
  },
];
