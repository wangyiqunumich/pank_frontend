import React from 'react';
import {render,screen} from '@testing-library/react';
import {PublicId,publicIdHref} from './PublicId';
import {PanelSchemaContext} from './panelSchema';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';
const policy=schema.panel_presentation;
test('raw accessions survive display spacing and links preserve namespace',()=>{
 const raw=['CL_0002064','NM_001234.2'];const before=JSON.stringify(raw);
 render(<PanelSchemaContext.Provider value={policy}><PublicId value={raw}>{['CL 0002064','NM 001234.2']}</PublicId></PanelSchemaContext.Provider>);
 expect(screen.getByText('CL 0002064').closest('a').href).toBe('https://purl.obolibrary.org/obo/CL_0002064');
 expect(screen.getByText('NM 001234.2').closest('a').href).toBe('https://www.ncbi.nlm.nih.gov/nuccore/NM_001234.2');
 expect(JSON.stringify(raw)).toBe(before);
});
test('numbers need an explicit public accession field; opaque/local identities remain text',()=>{
 expect(publicIdHref(9606,'organism_id_interactor_a',policy)).toContain('id=9606');
 expect(publicIdHref(9606,'donors_n',policy)).toBeNull();
 expect(publicIdHref('PUBMED:9006895','publication_source',policy)).toBe('https://pubmed.ncbi.nlm.nih.gov/9006895/');
 expect(publicIdHref('abcdef0123456789abcdef0123456789','id',policy)).toBeNull();
 expect(publicIdHref('CL_0002410_active','id',policy)).toBeNull();
 expect(publicIdHref('103','alt_id_biogrid',policy)).toBe('https://thebiogrid.org/interaction/103');
});
test('MSigDB systematic IDs resolve via source-native symbol, KEGG via its own accession',()=>{
 expect(publicIdHref('MSIGDB_HS_M47811','id',policy)).toBe('https://www.gsea-msigdb.org/gsea/msigdb/human/geneset/KEGG_MEDICUS_ENV_FACTOR_ARSENIC_TO_ELECTRON_TRANSFER_IN_COMPLEX_IV');
 expect(publicIdHref('N01394','external_id',policy)).toBe('https://www.kegg.jp/entry/N01394');
});
