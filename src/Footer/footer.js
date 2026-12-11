import './PkbFooter.scss'; // Import the CSS file for styles

import React, { useState } from 'react';

import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';

import { dataLibraryLink, integratedCellBrowserLink, menuSections, pankbaseBase } from '../NavBar/pankbaseLinks';

const highlightItems = [
    { label: 'PanKgraph', href: 'https://dev.pankgraph.org/' },
    { label: 'Data Library', href: dataLibraryLink },
    { label: 'Integrated Cell Browser', href: integratedCellBrowserLink },
];

function PkbFooter() {
    const [openSections, setOpenSections] = useState({});

    const toggleSection = (label) => {
        setOpenSections((prev) => ({ ...prev, [label]: !prev[label] }));
    };

    return (
        <div className="pkb-footer" style={{ minHeight: 'fit-content', height: 'auto', position: 'relative' }}>
            <div className="menu">
                <div className="main-menu-items">
                    {highlightItems.map((item) => (
                        <div className="menu-item-wrapper" key={item.href}>
                            <a className="menu-item menu-item-main" href={item.href} style={{ fontWeight: 600 }}>
                                {item.label}
                            </a>
                        </div>
                    ))}
                </div>
                {menuSections.map((item) => (
                    <div
                        className={`menu-item-wrapper${openSections[item.label] ? ' active' : ''}`}
                        key={item.href || item.label}
                    >
                        {item.href ? (
                            <a className="menu-item" href={item.href} style={{ fontWeight: 600 }}>
                                {item.label}
                            </a>
                        ) : (
                            <span className="menu-item menu-item-label" style={{ fontWeight: 600 }}>
                                {item.label}
                            </span>
                        )}
                        {item.subMenuItems && (
                            <>
                                <button
                                    type="button"
                                    className="submenu-toggle"
                                    aria-label={`Toggle ${item.label} submenu`}
                                    aria-expanded={!!openSections[item.label]}
                                    onClick={() => toggleSection(item.label)}
                                >
                                    <KeyboardArrowDownIcon fontSize="small" />
                                </button>
                                <div className="submenu">
                                    {item.subMenuItems.map((subItem) => (
                                        <a
                                            className="submenu-item"
                                            href={subItem.href || null}
                                            key={subItem.href || subItem.label}
                                        >
                                            {subItem.label}
                                        </a>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                ))}
            </div>
            <div className="info-rows">
                <div className="logo info-logo-1">
                    <a href={pankbaseBase}>
                        <img
                            className="footer-logo-img"
                            src="https://hugeampkpncms.org/sites/default/files/users/user32/pankbase/PanKbase_logo-black.svg"
                            alt="PanKbase Logo"
                        />
                    </a>
                </div>
                <div className="f-row-text info-text-1">
                    Supported by <strong>National Institutes of Health (NIH)</strong>{" "}
                    grants <strong>U24 DK138515</strong>, <strong>U24 DK138512</strong>
                    <br />
                    Supplemental funds from the{" "}
                    <strong>NIH Office of Data Science Strategies</strong>
                </div>
                <div className="logo info-logo-2">
                    <a href="https://hirnetwork.org/">
                        <img
                            className="footer-logo-img"
                            src="https://hirnetwork.org/2021/wp-content/uploads/2024/02/logo-hirn.svg"
                            alt="Hirn Logo"
                        />
                    </a>
                </div>
                <div className="f-row-text info-text-2">
                    Check out the latest developments from the Human Islet Resource Network (HIRN) through its newsletter detailing research advancements, funding opportunities, job openings, and more.
                </div>
            </div>
        </div>
    );
}

export default PkbFooter;
