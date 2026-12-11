import './styles.css';
import './IntermediatePage.css';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import DOMPurify from 'dompurify';
import JSON5 from 'json5';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useDispatch,
  useSelector,
} from 'react-redux';

import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import InfoIcon from '@mui/icons-material/Info';
import InfoOutlineIcon from '@mui/icons-material/InfoOutlined';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import WarningIcon from '@mui/icons-material/Warning';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Alert,
  Box,
  Button,
  Container,
  IconButton,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Skeleton,
  styled,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Tooltip,
  tooltipClasses,
  Typography,
  useMediaQuery,
} from '@mui/material';

import EmptyErrorState from './EmptyErrorState';
import notRelevant from '../image/not_relevant.png';
import { queryQueryResult } from '../redux/queryResultSlice';
import { apiPath, conventionalDownloadUrl } from '../vnext/api';
import useToolNavigation from '../vnext/useToolNavigation';
import { getDevConfig } from '../vnext/runtimeConfig';
import { groupToolResults, tabsQTL, toolLookupParams, toolSearchState, toolViewSchema } from '../vnext/toolSearch';
import { setSearchTerms } from '../redux/searchSlice';
import { queryViewSchema } from '../redux/viewSchemaSlice';
import tooltipsSchema from '../schema/tool_tips_schema.json';
import { trackGtagEvent } from '../utils/gtag';
import {
  addHighlight,
  replaceVariables,
} from '../utils/textProcessing';
import IntermediateKG from './IntermediateKG';

const getTotalCredibleSetCount = (results = []) => (
  results.reduce((sum, result) => sum + (result?.credible_sets?.length || 0), 0)
);

export { tabsQTL, qtlGroupKey } from '../vnext/toolSearch';

const WarningSNP = (
  <Alert
    variant="outlined"
    severity="warning"
    icon={<WarningAmberIcon fontSize="small" />}
    sx={{
      backgroundColor: "#FFF6EF",
      border: "1px solid #E77C40",
      color: "#E77C40",
      alignItems: "center",
      marginBottom: "10px",
      padding: "6px 12px",
      display: 'flex',
      fontSize: '15px',
      fontFamily: 'Open Sans',
      borderRadius: '8px',
    }}
  >
    Warning: The lead SNP of this credible set is not the SNP you searched for.
  </Alert>
);

export function ErrorComponent(props) {
  return <EmptyErrorState {...props} />;
}

const trackIntermediateEvent = (eventName, params = {}) => {
  trackGtagEvent(eventName, {
    source: 'intermediate_page',
    ...params,
  });
};

function IntermediatePage({ onContinue }) {
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const dispatch = useDispatch();

  const vnextEnabled = getDevConfig().vnextEnabled;
  const location = useLocation();
  const navigate = useNavigate();
  const toolLookupId = location.state?.toolLookupId;
  const prefetched = useSelector(({ queryResult }) =>
    toolLookupId && toolLookupId === queryResult.queryResultRequestId ? queryResult.queryResult : null
  );
  const { start, pending, message } = useToolNavigation(location.search);
  const nativeSearchState = useMemo(() => toolSearchState(location.search), [location.search]);
  const nativeViewSchema = useMemo(() => toolViewSchema(nativeSearchState), [nativeSearchState]);
  const { viewSchema: legacyViewSchema } = useSelector((state) => state.viewSchema);
  const { queryResult: legacyQueryResult } = useSelector((state) => state.queryResult);
  const [nativeQueryResult, setNativeQueryResult] = useState(null);
  const [nativeSearchError, setNativeSearchError] = useState(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const viewSchema = vnextEnabled ? nativeViewSchema : legacyViewSchema;
  const queryResult = vnextEnabled ? nativeQueryResult : legacyQueryResult;
  const [legacyCleanedResult, setLegacyCleanedResult] = useState(null);
  const cleanedQueryResult = vnextEnabled ? nativeQueryResult : legacyCleanedResult;
  const [isNeptune, setIsNeptune] = useState(false);

  useEffect(() => {
    if (!vnextEnabled && queryResult?.results) {
      let cleanedResult;
      if (isNeptune && typeof queryResult.results === 'string') {
        const parsedRecords = JSON5.parse(queryResult.results) || [];
        cleanedResult = parsedRecords
          .map((record) => {
            if (!record) return null;
            if (record.data_source || record.credible_sets) {
              return {
                data_source: record.data_source,
                credible_sets: Array.isArray(record.credible_sets) ? record.credible_sets : [],
              };
            }
            if (Array.isArray(record)) {
              return {
                data_source: record[0],
                credible_sets: Array.isArray(record[1]) ? record[1] : [],
              };
            }
            if (Array.isArray(record._fields)) {
              return {
                data_source: record._fields[0],
                credible_sets: Array.isArray(record._fields[1]) ? record._fields[1] : [],
              };
            }
            return null;
          })
          .filter(Boolean);
        // const lines = queryResult.results.trim().split('\n').slice(1);
        // cleanedResult = lines.map((line) => {
        //   const [dataSource, credibleSets] = JSON5.parse(`[${line}]`);
        //   return ({
        //     "data_source": dataSource,
        //     "credible_sets": credibleSets
        //   });
        // }
        // );
      }
      else {
        cleanedResult = queryResult.results?.[0]?.credible_sets?.map((cs) => ({
          "data_source": cs.data_source,
          "credible_sets": [cs]
        }));
      }
      const normalizedResult = Array.isArray(cleanedResult) ? cleanedResult : [];
      if (normalizedResult.length === 0 || getTotalCredibleSetCount(normalizedResult) === 0) {
        setLegacyCleanedResult({ results: normalizedResult });
        setError(true);
        setLoading(false);
        return;
      }
      setLegacyCleanedResult({ results: normalizedResult });
    }
  }, [queryResult, isNeptune, vnextEnabled]);

  const legacySearchState = useSelector((state) => state.search) || {
    sourceTerm: '',
    relationship: '',
    targetTerm: '',
    targetTermSymbol: '',
    sourceTermSymbol: '',
  };

  const searchState = vnextEnabled ? nativeSearchState : legacySearchState;

  const [selectedTab, setSelectedTab] = useState('Pancreatic eQTL');
  const [currPage, setCurrPage] = useState(1);

  const [notification, setNotification] = useState(true);
  const compact = useMediaQuery('(max-width: 699px)');

  const [toolTipsData, setToolTipsData] = useState({});
  const queryData = useMemo(
    () => cleanedQueryResult ? groupToolResults(cleanedQueryResult.results, searchState.relationship, vnextEnabled) : [],
    [cleanedQueryResult, searchState.relationship, vnextEnabled]
  );
  const singleMatch = useMemo(() => {
    const matches = queryData.flatMap(group => group.result);
    return matches.length === 1 ? matches[0] : null;
  }, [queryData]);

  const HtmlTooltip = styled(({ className, ...props }) => (
    <Tooltip {...props} classes={{ popper: className }} />
  ))(({ theme }) => ({
    [`& .${tooltipClasses.tooltip}`]: {
      backgroundColor: '#219197',
      color: 'rgba(255, 255, 255, 0.87)',
      maxWidth: 220,
      fontSize: theme.typography.pxToRem(12),
      border: '1px solid #dadde9',
      shadow: '0 0 10px rgba(0, 0, 0, 0.1)',
    },
  }));

  const TooltipComponent = ({ title, content }) => (
    <>
      &nbsp;&nbsp;<HtmlTooltip
        title={
          <React.Fragment>
            <Typography color="inherit" sx={{ fontFamily: 'Open Sans' }}>{title}</Typography>
            {content || toolTipsData?.intermediate?.[title] || ""}
          </React.Fragment>
        }
      >
        <InfoOutlineIcon sx={{
          verticalAlign: 'middle',
          color: '#1976d2',
          cursor: 'pointer',
          width: "0.7em",
        }} />
      </HtmlTooltip>
    </>);

  const floatKeys = [
    "purity",
    "pip",
    "lead_pip"
  ];

  const tableValue = (item, column) => {
    // replace parts of the column.key that are not '(', ')', or ' '
    if (!item || !column || !column.key) return "-";
    const displayItem = vnextEnabled && item.searched_snp ? { ...item, snp: item.searched_snp, pip: item.searched_pip } : item;
    const resultText = column.key.replace(/([^(\s)]+)/g, (match) => (
      displayItem[match] !== undefined && displayItem[match] !== null
        ? (floatKeys.includes(match)
          ? Number(displayItem[match]).toFixed(2)
          : displayItem[match]
        ) : "-"
    ));
    if (column.key === "snp (pip)" && item.lead_snp && item.lead_snp !== displayItem.snp) {
      return (
        <Box sx={{
          display: 'flex', flexDirection: 'row', alignItems: 'center', color: '#E77C40'
        }}>
          {resultText}
          <Tooltip title={WarningSNP} slotProps={{
            tooltip: {
              sx: {
                background: "none",
              },
            },
          }}>
            <WarningIcon />
          </Tooltip>
        </Box>
      );
    }
    return resultText;
  };

  const handleTabChange = (_, newValue) => {
    trackIntermediateEvent('intermediate_tab_change_click', { tab: newValue });
    setCurrPage(1);
    setSelectedTab(newValue);
  };

  const handlePageChange = (_, newPage) => {
    trackIntermediateEvent('intermediate_pagination_change_click', { page: newPage });
    setCurrPage(newPage);
  };

  useEffect(() => {
    const hasAnyCredibleSets = getTotalCredibleSetCount(cleanedQueryResult?.results || []) > 0;
    if (vnextEnabled) {
      // The request has its own timeout. A slow or failed request is not an
      // empty biological result, and only a received response can be empty.
      if (cleanedQueryResult) { setError(!hasAnyCredibleSets); setLoading(false); }
      return;
    }
    const timer = setTimeout(() => {
      if (!hasAnyCredibleSets) {
        console.log("No results found within timeout period.");
        setError(true);
      }
      setLoading(false);
    }, 15000);

    // Clear error if results are found in 3 seconds
    if (hasAnyCredibleSets) {
      console.log("Results found, clearing error.");
      setError(false);
      setLoading(false);
      clearTimeout(timer);
    }

    return () => clearTimeout(timer);
  }, [cleanedQueryResult, vnextEnabled]);

  // const getDescription = (name) => {
  //   const descriptions = {
  //     "eQTL GTEx":
  //       "Identifies genetic variants regulating gene expression in pancreatic tissue using GTEx data.",
  //     "eQTL Gene-level InsPIRE":
  //       "Identifies genetic variants regulating gene expression in islet tissue using InsPIRE data.",
  //     "splicing QTL GTEx":
  //       "Identifies genetic variants influencing RNA splicing in pancreatic tissue using GTEx data.",
  //   };
  //   return descriptions[name] || "";
  // };

  const processedQuestion = viewSchema?.question?.[0]
    ? addHighlight(replaceVariables(
      viewSchema.question[0],
      {
        sourceTerm: searchState.sourceTerm,
        targetTerm: searchState.targetTerm,
        sourceSymbol: searchState.sourceTermSymbol,
        targetSymbol: searchState.targetTermSymbol,
      }
    ))
    : 'Loading...';

  const handleSNPClick = useCallback((item, eventName, tab) => {
    if (!viewSchema?.question_for_result) return;
    trackIntermediateEvent(eventName, {
      selected_tab: tab,
      credible_set_id: item?.credible_set_id,
      lead_snp: item?.lead_snp,
    });
    if (vnextEnabled) {
      start(item, Boolean(singleMatch));
      return;
    }
    const {
      sourceTerm,
      targetTerm,
      relationship
    } = searchState;

    const additionalParams = sourceTerm.includes("snp@") ?
      {
        lead_snp: item.lead_snp,
        credible_set_id: item.credible_set_id,
      } : {};

    const params = new URLSearchParams({
      ...additionalParams,
      sourceTerm: sourceTerm.includes("@") ? sourceTerm : `${sourceTerm}@${item[sourceTerm]}`,
      targetTerm: targetTerm.includes("@") ? targetTerm : `${targetTerm}@${item[targetTerm]}`,
      relationship,
    });
    const resultLayout = new URLSearchParams(window.location.search).get('resultLayout');
    const resultPath = resultLayout === 'old' ? '/result' : '/result-new';
    const path = `${resultPath}?${params}`;
    if (singleMatch) window.location.replace(path);
    else window.location.assign(path);
  }, [viewSchema, searchState, vnextEnabled, singleMatch, start]);

  // Replace single-match bookmarks so Back cannot reopen the same result.
  useEffect(() => {
    if (singleMatch) {
      const tab = queryData.find(group => group.result.length)?.label;
      handleSNPClick(singleMatch, 'intermediate_result_view_click', tab);
    }
  }, [singleMatch, queryData, handleSNPClick]);

  const handleDownload = (category, item) => {
    const credibleSet = item.credible_set_id;
    if (vnextEnabled && item.download_url?.startsWith('https://api-dev.pankgraph.org/api/conventional/download?')) {
      window.open(conventionalDownloadUrl(item.download_url), '_blank', 'noopener');
      return;
    }
    trackIntermediateEvent('intermediate_credible_set_download_click', {
      category,
      credible_set_id: credibleSet,
    });
    const folder = tabsQTL.find(tab => tab.label === category)?.folder || "";
    const url = vnextEnabled
      ? apiPath(`/resources/download?${new URLSearchParams({ source: folder, credible_set: credibleSet })}`)
      : `https://pank-s3-to-share.s3.us-east-1.amazonaws.com/${folder}/${credibleSet}.txt`;
    window.open(url, "_blank");
    // fetch(url)
    //   .then(response => {
    //     if (!response.ok) {
    //       throw new Error('Network response was not ok');
    //     }
    //     return response.text();
    //   })
    //   .then(data => {
    //     const blob = new Blob([data], { type: 'text/plain' });
    //     const link = document.createElement('a');
    //     link.href = window.URL.createObjectURL(blob);
    //     link.download = `${credibleSet}__ld.txt`;
    //     document.body.appendChild(link);
    //     link.click();
    //     document.body.removeChild(link);
    //   })
    //   .catch(error => {
    //     console.error('There was a problem with the fetch operation:', error);
    //   });
  };

  // read URL parameters and update Redux store
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const sourceTerm = params.get('sourceTerm');
    const relationship = params.get('relationship');
    const targetTerm = params.get('targetTerm');
    const sourceSymbol = params.get('sourceSymbol') || "";
    const targetSymbol = params.get('targetSymbol') || params.get('targetTerm')?.split('@')[1] || "";
    if (sourceTerm && relationship && targetTerm) {
      dispatch(
        setSearchTerms({
          sourceTerm,
          relationship,
          targetTerm,
          targetTermSymbol: targetSymbol || "",
          sourceTermSymbol: sourceSymbol || "",
        })
      );

      dispatch(
        queryViewSchema({
          sourceTerm,
          relationship,
          targetTerm,
        })
      );

      const questionType = `${sourceTerm.split("@")[0]} - ${relationship} - ${targetTerm.split("@")[0]}`;
      const specificType = `${sourceTerm.includes("@") ? "specific" : "general"} - relationship - ${targetTerm.includes("@") ? "specific" : "general"}`;
      setToolTipsData(tooltipsSchema[questionType]?.[specificType]);
    }
  }, [dispatch, location.search]);

  useEffect(() => {
    if (vnextEnabled) {
      let active = true;
      let task;
      setLoading(true);
      setError(false);
      setNativeQueryResult(null);
      setNativeSearchError(null);
      try {
        if (prefetched && !searchAttempt) {
          setNativeQueryResult(prefetched);
          return;
        }
        task = dispatch(queryQueryResult(toolLookupParams(searchState)));
        task.unwrap().then(result => { if (active) setNativeQueryResult(result); }).catch(failure => {
          if (active) { setNativeSearchError(failure); setError(true); setLoading(false); }
        });
      } catch (failure) { setNativeSearchError(failure); setError(true); setLoading(false); }
      return () => { active = false; task?.abort(); };
    }
    if (viewSchema?.cyper_for_intermediate_page) {
      const processedCypher = replaceVariables(
        viewSchema.cyper_for_intermediate_page,
        {
          sourceTerm: searchState.sourceTerm,
          targetTerm: searchState.targetTerm
        }
      );

      setIsNeptune(!searchState.sourceTerm.includes("snp@"));

      const task = dispatch(queryQueryResult({
        query: processedCypher,
        // query rds if sourceTerm is a SNP
        // otherwise query neptune db
        isNeptune: !searchState.sourceTerm.includes("snp@"),
      }));
      task.unwrap().catch(() => {});
      return () => { task?.abort(); };
    }
  }, [dispatch, viewSchema, searchState, vnextEnabled, searchAttempt, prefetched]);

  useEffect(() => {
    if (queryData.length > 0) {
      setSelectedTab(queryData.find(group => group.result.length > 0)?.label || 'Pancreatic eQTL');
    }
  }, [queryData]);

  if (error && vnextEnabled) {
    const denied = ['401', '403'].includes(String(nativeSearchError?.code || nativeSearchError?.status || ''));
    const partialCoverage = nativeQueryResult?.coverage?.complete === false;
    const title = nativeSearchError
      ? (denied ? 'Search access denied' : 'Search is unavailable')
      : (partialCoverage ? 'No matching records in the indexed sources' : 'No matching records returned');
    const message = nativeSearchError
      ? (denied
        ? 'Refresh the page and retry the search. If access is still denied, contact support.'
        : 'The search could not be completed. Retry the search to check the available evidence; this failure does not indicate an absence of associations.')
      : (partialCoverage
        ? 'Only currently indexed source files were searched. Additional associations may not yet be indexed; this result does not establish that the association is absent.'
        : 'The configured graph returned no matching records for this search. This result does not establish that the association is absent.');
    return <Container disableGutters maxWidth={false} className="pk-search-state-wrap">
      <Box className="pk-state-panel" role={nativeSearchError ? 'alert' : 'status'} aria-labelledby="pk-search-state-title" aria-describedby="pk-search-state-description">
        <Box component="img" src={notRelevant} alt="" aria-hidden="true" sx={{ width: 160, height: 160, objectFit: 'contain' }} />
        <Typography component="h1" id="pk-search-state-title" className="pk-state-title">{title}</Typography>
        <Typography component="p" id="pk-search-state-description" className="pk-state-description">{message}</Typography>
        <Box className="pk-state-panel__actions">
          <Button variant="contained" onClick={() => setSearchAttempt(attempt => attempt + 1)}>Retry search</Button>
          {denied && <Button variant="outlined" onClick={() => window.location.reload()}>Refresh page</Button>}
        </Box>
      </Box>
    </Container>;
  }

  // Legacy no-data presentation remains unchanged.
  if (error) return <ErrorComponent errorTitle={viewSchema?.inter_error_title} errorMessage={viewSchema?.inter_error_message} />;

  const records = queryData.find(group => group.label === selectedTab)?.result || [];
  const pageRecords = records.slice((currPage - 1) * 5, currPage * 5);
  const columns = (viewSchema?.intermediate_page_table || []).map(column => {
    const [label, key] = Object.entries(column)[0];
    return { label: label === 'num' ? '#' : label, key };
  });

  const columnTitle = label => {
    const title = compact && label === '#' ? 'Variants' : label;
    const hint = toolTipsData?.intermediate_page_table?.[label];
    if (!hint) return title;
    return (
      <Tooltip title={hint}>
        <span>{title}<InfoIcon sx={{ ml: 0.5, fontSize: 14, verticalAlign: 'middle' }} /></span>
      </Tooltip>
    );
  };

  const credibleSet = item => (
    <Box className="intermediate-set">
      <span>{item[columns[0]?.key]}</span>
      {(!vnextEnabled || item.download_url || tabsQTL.some(tab => tab.data_source === item.data_source)) && (
        <IconButton aria-label="download" sx={{ color: '#3A838B', p: 0.5 }} onClick={() => handleDownload(selectedTab, item)}>
          <DownloadIcon fontSize="small" />
        </IconButton>
      )}
    </Box>
  );

  const viewButton = item => (
    <Button disabled={Boolean(pending)} onClick={() => handleSNPClick(item, 'intermediate_view_click', selectedTab)}
      sx={{
        textTransform: 'none', lineHeight: 1.5, fontFamily: 'Open Sans', fontWeight: 700,
        fontSize: { xs: 14, sm: 16 }, py: 1, px: 1.5, bgcolor: '#219197',
        borderRadius: '8px', color: 'white', '&:hover': { bgcolor: '#147E83' },
      }}>
      View
    </Button>
  );

  return (
    <Container disableGutters maxWidth={false} className="intermediate-page">
      <Box className="intermediate-question">
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <Typography sx={{ fontFamily: 'Open Sans', fontSize: { xs: 16, sm: 20 }, fontWeight: 600 }}>
            Question<TooltipComponent title="Question" />
          </Typography>
          <a href="/" onClick={event => {
            trackIntermediateEvent('intermediate_cancel_click');
            if (toolLookupId) {
              event.preventDefault();
              navigate(-1);
            }
          }}>CANCEL</a>
        </Box>
        <Typography sx={{ fontFamily: 'Open Sans', fontSize: { xs: 19, sm: 24 }, fontWeight: 600, overflowWrap: 'anywhere' }}
          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(processedQuestion) }}
        />
      </Box>
      <div className="intermediate-columns">
        {loading ? <>
          <Skeleton variant="rounded" height={420} />
          <Skeleton variant="rounded" height={420} />
        </> : <>
          <section className="intermediate-panel">
            <h2>Result<TooltipComponent title="Result" /></h2>
            <Typography sx={{ mb: 1.5, fontSize: { xs: 14, sm: 16 }, fontFamily: 'Open Sans' }}>
              {vnextEnabled ? <>
                <span style={{ color: '#3A838B', fontWeight: 700 }}>{searchState.relationship === 'GWAS' ? 'Select a recorded T1D GWAS signal to inspect its evidence.' : 'Select a QTL record from the pancreatic and islet datasets below.'}</span>
                {queryResult?.coverage?.complete === false && ' These results cover currently indexed source files; additional associations may not yet be indexed.'}
              </> : <>Found <span style={{ color: '#3A838B', fontWeight: 700 }}>four</span> categories of Quantitative Trait Loci (QTL) data, derived from pancreatic and islet tissue samples.</>}
            </Typography>
            {notification && (
              <Alert variant="outlined" severity="info" icon={<NotificationsNoneIcon fontSize="small" />}
                sx={{ bgcolor: 'white', alignItems: 'center', mb: 1, py: 0, px: 1.5, borderRadius: '8px', fontFamily: 'Open Sans' }}
                action={<IconButton size="small" color="inherit" aria-label="Dismiss notification" onClick={() => {
                  trackIntermediateEvent('intermediate_notification_close_click');
                  setNotification(false);
                }}><CloseIcon fontSize="small" /></IconButton>}>
                Select “View” to open a record.
              </Alert>
            )}
            {message && <Alert severity="error" sx={{ mb: 1 }}>{message}</Alert>}
            {pending && <Typography role="status" sx={{ mb: 1, color: '#006766' }}>{pending}</Typography>}
            {compact ? (
              <Select fullWidth size="small" value={selectedTab}
                onChange={event => handleTabChange(event, event.target.value)}
                inputProps={{ 'aria-label': 'Result category' }}
                sx={{ bgcolor: 'white', color: '#28777b', fontFamily: 'Open Sans', fontSize: 14,
                  fontWeight: 700, mb: 1.5, borderRadius: '8px', '& .MuiSelect-select': { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}>
                {queryData.map(option => (
                  <MenuItem key={option.label} value={option.label} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 14 }}>
                    {option.label} ({option.result.length})
                  </MenuItem>
                ))}
              </Select>
            ) : (
              <Tabs value={selectedTab} onChange={handleTabChange} variant={queryData.length > 1 && queryData.length <= 4 ? 'fullWidth' : 'scrollable'}
                scrollButtons="auto" aria-label="Result categories" sx={{
                  '& .MuiTabs-scrollButtons': { width: 24 },
                  '& .MuiTab-root': {
                    textTransform: 'none', fontFamily: 'Open Sans', fontSize: 15, textWrap: 'balance',
                    fontWeight: 500, p: 1, overflowWrap: 'anywhere', color: '#263b44',
                    '&.Mui-selected': { color: '#28777b', fontWeight: 700 },
                  },
                  '& .MuiTabs-indicator': { backgroundColor: '#3A838B' },
                }}>
                {queryData.map(option => (
                  <Tab key={option.label} label={`${option.label} (${option.result.length})`} value={option.label} />
                ))}
              </Tabs>
            )}
            {!records.length ? (
              <Typography role="status" sx={{ textAlign: 'center', p: 3 }}>No records in this category.</Typography>
            ) : compact ? (
              <ul className="intermediate-records">
                {pageRecords.map(item => (
                  <li key={item.edge_id || item.credible_set_id}>
                    <div className="intermediate-record-header">{credibleSet(item)}{viewButton(item)}</div>
                    <dl className={columns.some(column => column.key === 'purity') ? 'intermediate-lead' : undefined}>
                      {columns.slice(1).map(column => (
                        <div key={column.key}>
                          <dt>{columnTitle(column.label)}</dt>
                          <dd>{tableValue(item, column)}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            ) : (
              <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: '8px' }}>
                <Table size="small" className="intermediate-table">
                  <TableHead>
                    <TableRow>
                      {columns.map(column => <TableCell key={column.key}>{columnTitle(column.label)}</TableCell>)}
                      <TableCell>{columnTitle('Action')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pageRecords.map(item => (
                      <TableRow hover key={item.edge_id || item.credible_set_id}>
                        <TableCell>{credibleSet(item)}</TableCell>
                        {columns.slice(1).map(column => (
                          <TableCell key={column.key}>{tableValue(item, column)}</TableCell>
                        ))}
                        <TableCell>{viewButton(item)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
            <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
              <Typography sx={{ fontFamily: 'Open Sans', fontWeight: 600, fontSize: { xs: 14, sm: 16 } }}>
                Total records: {records.length}
              </Typography>
              {records.length > 5 && <Pagination count={Math.ceil(records.length / 5)} page={currPage}
                size={compact ? 'small' : 'medium'} siblingCount={compact ? 0 : 1} onChange={handlePageChange} />}
            </Box>
          </section>
          <section className="intermediate-panel intermediate-graph">
            <h2>Graph Viewer<TooltipComponent title="Graph Viewer" /></h2>
            {pageRecords.length > 0 && <IntermediateKG data={{
              credible_sets: pageRecords,
              type: vnextEnabled && searchState.relationship === 'GWAS' ? 'gwas' : searchState.sourceTerm.includes('snp@') ? 'qtl' : 'qtl_lead',
              intersectPositions: [
                searchState.sourceTerm.includes('@') ? ['right'] : [],
                searchState.targetTerm.includes('@') ? ['left'] : [],
              ].flat(),
            }} />}
          </section>
        </>}
      </div>
    </Container>
  );
}

export default IntermediatePage;
