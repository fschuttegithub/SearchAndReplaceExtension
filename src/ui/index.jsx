import React, {
    StrictMode,
    useCallback,
    useMemo,
    useState,
} from "react";
import { createRoot } from "react-dom/client";
import { getStudioProApi } from "@mendix/extensions-api";

const generateMatchId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    const timePart = Date.now().toString(36);
    const randomPart = Math.random().toString(36).substring(2, 10);
    return `${timePart}-${randomPart}`;
};

const COMPONENT_API_KEYS = [
    "microflows",
    "nanoflows",
    "pages",
    "domainModels",
    "microflowRules",
    "microflowActions",
    "enumerations",
    "documents",
    "layouts",
    "snippets",
    "tasks",
    "workflows",
    "scheduledEvents",
];

const styles = {
    page: {
        minHeight: "100vh",
        margin: 0,
        padding: "2rem",
        boxSizing: "border-box",
        fontFamily: "Segoe UI, sans-serif",
        backgroundColor: "#1b1d23",
        color: "#f4f6fb",
        display: "flex",
        justifyContent: "center",
    },
    panel: {
        width: "100%",
        maxWidth: "960px",
        backgroundColor: "#262a33",
        borderRadius: "12px",
        padding: "2.5rem",
        boxShadow: "0 18px 40px rgba(0, 0, 0, 0.35)",
    },
    formRow: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: "1rem",
        marginTop: "1.5rem",
        alignItems: "end",
    },
    input: {
        width: "100%",
        padding: "0.7rem 0.85rem",
        borderRadius: "10px",
        border: "1px solid #404654",
        backgroundColor: "#1f232d",
        color: "#f4f6fb",
        fontSize: "0.95rem",
    },
    button: {
        padding: "0.7rem 1.35rem",
        borderRadius: "10px",
        border: "none",
        cursor: "pointer",
        background: "linear-gradient(135deg, #4f46e5, #3b82f6)",
        color: "#ffffff",
        fontWeight: 600,
        letterSpacing: "0.3px",
    },
    buttonDisabled: {
        opacity: 0.6,
        cursor: "not-allowed",
    },
    errorBox: {
        marginTop: "1.5rem",
        padding: "0.9rem 1rem",
        borderRadius: "10px",
        backgroundColor: "#3f1f24",
        border: "1px solid #a8324a",
        color: "#fbb6c1",
    },
    results: {
        marginTop: "2rem",
        padding: 0,
        listStyle: "none",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
    },
    resultItem: {
        padding: "1rem 1.25rem",
        borderRadius: "10px",
        backgroundColor: "#1f232d",
        border: "1px solid #2f3544",
        display: "flex",
        flexDirection: "column",
        gap: "0.5rem",
    },
    statusBadge: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: "90px",
        padding: "0.25rem 0.65rem",
        borderRadius: "999px",
        fontSize: "0.8rem",
        fontWeight: 600,
        textTransform: "capitalize",
    },
    valueBox: {
        backgroundColor: "rgba(255, 255, 255, 0.05)",
        borderRadius: "6px",
        padding: "0.5rem 0.75rem",
        fontFamily: "Consolas, 'Courier New', monospace",
        fontSize: "0.85rem",
    },
    matchFooter: {
        display: "flex",
        gap: "0.75rem",
        alignItems: "center",
        flexWrap: "wrap",
    },
    replaceButton: {
        padding: "0.4rem 1rem",
        borderRadius: "6px",
        border: "none",
        cursor: "pointer",
        backgroundColor: "#4f46e5",
        color: "#ffffff",
        fontWeight: 600,
        fontSize: "0.8rem",
        letterSpacing: "0.2px",
    },
    replaceButtonDisabled: {
        opacity: 0.6,
        cursor: "not-allowed",
    },
    errorText: {
        color: "#fca5a5",
        fontSize: "0.85rem",
    },
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const formatPropertyPath = (path) =>
    path
        .map((segment) =>
            typeof segment === "number" ? `[${segment}]` : String(segment)
        )
        .join(" > ");

const findInObjectRecursive = (root, searchTermLower, unitId) => {
    const matches = [];
    const visited = new WeakSet();

    const visit = (value, context) => {
        if (typeof value === "string") {
            if (value.toLowerCase().includes(searchTermLower)) {
                matches.push({
                    propertyPath: context.path,
                    currentValue: value,
                    propertyName:
                        typeof context.propertyName === "string"
                            ? context.propertyName
                            : null,
                    targetId:
                        typeof context.elementId === "string" &&
                        context.elementId
                            ? context.elementId
                            : unitId || null,
                    elementType:
                        typeof context.elementType === "string"
                            ? context.elementType
                            : null,
                });
            }
            return;
        }

        if (!value || typeof value !== "object") {
            return;
        }

        if (visited.has(value)) {
            return;
        }
        visited.add(value);

        let nextElementId = context.elementId;
        let nextElementType = context.elementType;
        if (typeof value.$ID === "string") {
            nextElementId = value.$ID;
        }
        if (typeof value.$Type === "string") {
            nextElementType = value.$Type;
        }

        if (Array.isArray(value)) {
            value.forEach((item, index) =>
                visit(item, {
                    path: context.path.concat(index),
                    elementId: nextElementId,
                    elementType: nextElementType,
                    propertyName: context.propertyName,
                })
            );
            return;
        }

        Object.entries(value).forEach(([key, child]) => {
            if (key.startsWith("$") || child === undefined || child === null) {
                return;
            }
            visit(child, {
                path: context.path.concat(key),
                elementId: nextElementId,
                elementType: nextElementType,
                propertyName: key,
            });
        });
    };

    visit(root, {
        path: [],
        elementId:
            (root && typeof root.$ID === "string" && root.$ID) ||
            (typeof unitId === "string" ? unitId : null),
        elementType: root && typeof root.$Type === "string" ? root.$Type : null,
        propertyName: null,
    });
    return matches;
};

const setNestedProperty = (object, propertyPath, transform) => {
    if (
        !object ||
        typeof object !== "object" ||
        !Array.isArray(propertyPath) ||
        propertyPath.length === 0
    ) {
        return null;
    }

    let cursor = object;
    for (let index = 0; index < propertyPath.length - 1; index += 1) {
        const segment = propertyPath[index];
        if (
            cursor === null ||
            cursor === undefined ||
            (typeof segment !== "string" && typeof segment !== "number")
        ) {
            return null;
        }
        cursor = cursor[segment];
    }

    const finalSegment = propertyPath[propertyPath.length - 1];
    if (
        cursor === null ||
        cursor === undefined ||
        (typeof finalSegment !== "string" && typeof finalSegment !== "number")
    ) {
        return null;
    }

    const currentValue = cursor[finalSegment];
    if (typeof currentValue !== "string") {
        return null;
    }

    const nextValue = transform(currentValue);
    if (typeof nextValue !== "string" || nextValue === currentValue) {
        return null;
    }

    cursor[finalSegment] = nextValue;
    return nextValue;
};

const loadUnit = async (componentApi, unitId, unitInfo) => {
    if (!componentApi) {
        return null;
    }

    const matchesUnit = (info) => {
        const candidateId =
            info?.$ID ?? info?.id ?? info?.unitId ?? info?.documentId ?? "";
        return candidateId === unitId;
    };

    if (typeof componentApi.loadAll === "function") {
        try {
            const units = await componentApi.loadAll(matchesUnit, 1);
            if (Array.isArray(units) && units.length > 0) {
                return units[0];
            }
        } catch (_) {
            // ignore and fall back
        }
    }

    if (typeof componentApi.loadUnit === "function") {
        try {
            return await componentApi.loadUnit(unitId);
        } catch (_) {
            // ignore and fall back
        }
    }

    if (
        typeof componentApi.loadUnits === "function" &&
        unitInfo &&
        (unitInfo.$Type || unitInfo.type)
    ) {
        try {
            const units = await componentApi.loadUnits(
                unitInfo.$Type ?? unitInfo.type,
                [unitId]
            );
            if (Array.isArray(units) && units.length > 0) {
                return units[0];
            }
        } catch (_) {
            // ignore and fail below
        }
    }

    return null;
};

function App() {
    const [searchTerm, setSearchTerm] = useState("");
    const [replaceTerm, setReplaceTerm] = useState("");
    const [results, setResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [isReplacing, setIsReplacing] = useState(false);
    const [error, setError] = useState(null);

    const handleSearch = useCallback(async () => {
        const trimmedSearch = searchTerm.trim();
        if (!trimmedSearch) {
            setError("Enter text to search for.");
            setResults([]);
            return;
        }

        if (typeof window === "undefined" || !window.componentContext) {
            setError("Component context is not available.");
            setResults([]);
            return;
        }

        setIsSearching(true);
        setError(null);
        setResults([]);

        try {
            const studioPro = getStudioProApi(window.componentContext);
            const modelApis = studioPro?.app?.model ?? {};

            const availableComponents = COMPONENT_API_KEYS.map(
                (componentKey) => ({
                    componentKey,
                    api: modelApis?.[componentKey],
                })
            ).filter(
                (entry) =>
                    entry.api &&
                    typeof entry.api.getUnitsInfo === "function" &&
                    (typeof entry.api.loadAll === "function" ||
                        typeof entry.api.loadUnit === "function" ||
                        typeof entry.api.loadUnits === "function")
            );

            if (!availableComponents.length) {
                throw new Error(
                    "No searchable component APIs are available in Studio Pro."
                );
            }

            const componentInfoTasks = availableComponents.map((entry) =>
                entry.api
                    .getUnitsInfo()
                    .then((infos) => ({
                        ...entry,
                        infos: Array.isArray(infos) ? infos : [],
                    }))
                    .catch(() => ({
                        ...entry,
                        infos: [],
                    }))
            );

            const componentInfos = await Promise.all(componentInfoTasks);
            const lowerSearch = trimmedSearch.toLowerCase();
            const aggregatedMatches = [];

            for (const { componentKey, api, infos } of componentInfos) {
                for (const info of infos) {
                    const unitId =
                        info?.$ID ??
                        info?.id ??
                        info?.unitId ??
                        info?.documentId ??
                        "";
                    if (!unitId) {
                        continue;
                    }

                    const unit = await loadUnit(api, unitId, info);
                    if (!unit) {
                        continue;
                    }

                    const matches = findInObjectRecursive(
                        unit,
                        lowerSearch,
                        unitId
                    );
                    for (const match of matches) {
                        aggregatedMatches.push({
                            id: generateMatchId(),
                            unitId,
                            unitName:
                                info?.name ??
                                info?.documentName ??
                                unit?.name ??
                                "(unnamed)",
                            unitType: info?.$Type ?? info?.type ?? unit?.$Type,
                            moduleName:
                                info?.moduleName ?? unit?.moduleName ?? "",
                            componentKey,
                            propertyPath: match.propertyPath,
                            currentValue: match.currentValue,
                            propertyName: match.propertyName,
                            targetId: match.targetId,
                            elementType: match.elementType,
                            status: "pending",
                            error: null,
                        });
                    }
                }
            }

            setResults(aggregatedMatches);
            if (!aggregatedMatches.length) {
                setError(
                    `No matches were found containing "${trimmedSearch}".`
                );
            }
        } catch (searchError) {
            const message =
                searchError instanceof Error
                    ? searchError.message
                    : String(searchError ?? "Search failed.");
            setError(message);
            setResults([]);
        } finally {
            setIsSearching(false);
        }
    }, [searchTerm]);

    const processUnitReplacements = useCallback(
        async (unitId, componentKey, matchesForUnit) => {
            if (!matchesForUnit.length) {
                return new Map();
            }

            if (typeof window === "undefined" || !window.componentContext) {
                throw new Error("Component context is not available.");
            }

            const trimmedSearch = searchTerm.trim();
            if (!trimmedSearch) {
                throw new Error("Search term is required to replace values.");
            }

            const studioPro = getStudioProApi(window.componentContext);
            const modelApis = studioPro?.app?.model ?? {};
            const component = modelApis?.[componentKey];
            if (!component) {
                throw new Error(
                    `Component API "${componentKey}" is not available.`
                );
            }

            const unit = await loadUnit(component, unitId, {
                $Type: matchesForUnit[0].unitType,
                type: matchesForUnit[0].unitType,
            });
            if (!unit) {
                throw new Error(`Unable to load unit "${unitId}".`);
            }

            const pattern = new RegExp(escapeRegExp(trimmedSearch), "gi");
            const replacementValue = String(replaceTerm ?? "");
            const updates = new Map();
            const operations = [];
            let modified = false;
            let requiresSave = false;

            for (const match of matchesForUnit) {
                const propertyPath = Array.isArray(match.propertyPath)
                    ? match.propertyPath
                    : [];
                const updatedValue = setNestedProperty(
                    unit,
                    propertyPath,
                    (value) => value.replace(pattern, replacementValue)
                );
                if (typeof updatedValue === "string") {
                    modified = true;
                    updates.set(match.id, updatedValue);
                    if (
                        typeof match.propertyName === "string" &&
                        match.propertyName &&
                        typeof match.targetId === "string" &&
                        match.targetId
                    ) {
                        operations.push({
                            type: "setProperty",
                            unitId,
                            targetId: match.targetId,
                            propertyName: match.propertyName,
                            value: updatedValue,
                        });
                    } else {
                        requiresSave = true;
                    }
                }
            }

            if (modified) {
                if (operations.length) {
                    try {
                        await component.applyChanges(operations);
                    } catch (operationError) {
                        const message =
                            operationError instanceof Error
                                ? operationError.message
                                : String(operationError ?? "Unknown error");
                        throw new Error(
                            `Failed to apply changes for unit "${unitId}": ${message}`
                        );
                    }
                }
                if (requiresSave || !operations.length) {
                    if (typeof component.save !== "function") {
                        throw new Error(
                            `Component API "${componentKey}" does not support saving documents.`
                        );
                    }
                    await component.save(unit);
                }
            }

            return updates;
        },
        [replaceTerm, searchTerm]
    );

    const handleReplaceOne = useCallback(
        async (matchId) => {
            const match = results.find((item) => item.id === matchId);
            if (!match || match.status === "success") {
                return;
            }

            setIsReplacing(true);
            setResults((previous) =>
                previous.map((item) =>
                    item.id === matchId
                        ? { ...item, status: "replacing", error: null }
                        : item
                )
            );

            try {
                const updates = await processUnitReplacements(match.unitId, match.componentKey, [
                    match,
                ]);

                setResults((previous) =>
                    previous.map((item) => {
                        if (item.id !== matchId) {
                            return item;
                        }
                        const nextValue = updates.get(matchId);
                        if (updates.size === 0) {
                            return {
                                ...item,
                                status: "success",
                                error: null,
                            };
                        }
                        return {
                            ...item,
                            status: "success",
                            currentValue:
                                typeof nextValue === "string"
                                    ? nextValue
                                    : item.currentValue,
                            error: null,
                        };
                    })
                );
            } catch (replaceError) {
                const message =
                    replaceError instanceof Error
                        ? replaceError.message
                        : String(replaceError ?? "Replace failed.");
                setResults((previous) =>
                    previous.map((item) =>
                        item.id === matchId
                            ? { ...item, status: "error", error: message }
                            : item
                    )
                );
            } finally {
                setIsReplacing(false);
            }
        },
        [processUnitReplacements, results]
    );

    const handleReplaceAll = useCallback(async () => {
        const pendingMatches = results.filter(
            (item) => item.status === "pending"
        );
        if (!pendingMatches.length) {
            return;
        }

        setIsReplacing(true);
        setError(null);
        setResults((previous) =>
            previous.map((item) =>
                item.status === "pending"
                    ? { ...item, status: "replacing", error: null }
                    : item
            )
        );

        try {
            const groups = new Map();
            for (const match of pendingMatches) {
                const key = `${match.componentKey}::${match.unitId}`;
                if (!groups.has(key)) {
                    groups.set(key, []);
                }
                groups.get(key).push(match);
            }

            const tasks = Array.from(groups.entries()).map(
                ([key, matchesForUnit]) => {
                    const [componentKey, unitId] = key.split("::");
                    return processUnitReplacements(
                        unitId,
                        componentKey,
                        matchesForUnit
                    )
                        .then((updates) => ({
                            key,
                            status: "fulfilled",
                            updates,
                        }))
                        .catch((reason) => ({
                            key,
                            status: "rejected",
                            reason,
                        }));
                }
            );

            const settled = await Promise.all(tasks);
            const settledMap = new Map(
                settled.map((item) => [item.key, item])
            );

            setResults((previous) =>
                previous.map((item) => {
                    if (item.status !== "replacing") {
                        return item;
                    }
                    const groupKey = `${item.componentKey}::${item.unitId}`;
                    const result = settledMap.get(groupKey);
                    if (!result) {
                        return item;
                    }
                    if (result.status === "fulfilled") {
                        const nextValue =
                            result.updates instanceof Map
                                ? result.updates.get(item.id)
                                : undefined;
                        return {
                            ...item,
                            status: "success",
                            currentValue:
                                typeof nextValue === "string"
                                    ? nextValue
                                    : item.currentValue,
                            error: null,
                        };
                    }

                    const reason = result.reason;
                    const message =
                        reason instanceof Error
                            ? reason.message
                            : String(reason ?? "Replace failed.");
                    return { ...item, status: "error", error: message };
                })
            );
        } catch (replaceAllError) {
            const message =
                replaceAllError instanceof Error
                    ? replaceAllError.message
                    : String(replaceAllError ?? "Replace all failed.");
            setError(message);
            setResults((previous) =>
                previous.map((item) =>
                    item.status === "replacing"
                        ? { ...item, status: "error", error: message }
                        : item
                )
            );
        } finally {
            setIsReplacing(false);
        }
    }, [processUnitReplacements, results]);

    const statusSummary = useMemo(() => {
        const total = results.length;
        if (!total) {
            return "No matches yet. Run a search to view results.";
        }
        const pending = results.filter((item) => item.status === "pending")
            .length;
        const succeeded = results.filter((item) => item.status === "success")
            .length;
        const failed = results.filter((item) => item.status === "error").length;
        return `Matches: ${total} | Pending: ${pending} | Success: ${succeeded} | Errors: ${failed}`;
    }, [results]);

    const onSubmit = useCallback(
        (event) => {
            event.preventDefault();
            if (!isSearching) {
                void handleSearch();
            }
        },
        [handleSearch, isSearching]
    );

    const findDisabled = isSearching || !searchTerm.trim();
    const replaceAllDisabled =
        isSearching ||
        isReplacing ||
        !results.some((item) => item.status === "pending");

    const statusStyles = {
        pending: { backgroundColor: "#353b4b", color: "#d0d4e4" },
        replacing: { backgroundColor: "#3b82f6", color: "#ffffff" },
        success: { backgroundColor: "#22c55e", color: "#052e16" },
        error: { backgroundColor: "#f87171", color: "#450a0a" },
    };

    return (
        <div style={styles.page}>
            <div style={styles.panel}>
                <h1 style={{ margin: 0 }}>Search and Replace</h1>
                <p style={{ marginTop: "0.75rem", color: "#c2c7d4" }}>
                    Search Mendix documents for a string and replace matches
                    with a new value.
                </p>
                <form style={styles.formRow} onSubmit={onSubmit}>
                    <label style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ marginBottom: "0.35rem" }}>Find</span>
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(event) =>
                                setSearchTerm(event.target.value)
                            }
                            style={styles.input}
                            placeholder="Enter text to search"
                            disabled={isSearching || isReplacing}
                        />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ marginBottom: "0.35rem" }}>
                            Replace with
                        </span>
                        <input
                            type="text"
                            value={replaceTerm}
                            onChange={(event) =>
                                setReplaceTerm(event.target.value)
                            }
                            style={styles.input}
                            placeholder="Enter replacement text"
                            disabled={isSearching}
                        />
                    </label>
                    <button
                        type="submit"
                        style={{
                            ...styles.button,
                            ...(findDisabled ? styles.buttonDisabled : {}),
                        }}
                        disabled={findDisabled}
                    >
                        {isSearching ? "Searching..." : "Find All"}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleReplaceAll()}
                        style={{
                            ...styles.button,
                            ...(replaceAllDisabled
                                ? styles.buttonDisabled
                                : {}),
                        }}
                        disabled={replaceAllDisabled}
                    >
                        {isReplacing ? "Replacing..." : "Replace All"}
                    </button>
                </form>
                <div style={{ marginTop: "1.5rem", color: "#9aa2b5" }}>
                    {statusSummary}
                </div>
                {error ? <div style={styles.errorBox}>{error}</div> : null}
                {results.length ? (
                    <ul style={styles.results}>
                        {results.map((match) => {
                            const badgeStyle =
                                statusStyles[match.status] ?? statusStyles.pending;
                            const replaceDisabled =
                                match.status !== "pending" || isReplacing;

                            return (
                                <li key={match.id} style={styles.resultItem}>
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            gap: "1rem",
                                            flexWrap: "wrap",
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontWeight: 600 }}>
                                                {match.unitName}
                                            </div>
                                            <div
                                                style={{
                                                    fontSize: "0.85rem",
                                                    color: "#b9bfd1",
                                                }}
                                            >
                                                {match.moduleName
                                                    ? `${match.moduleName} - ${match.unitType ?? "Unknown"}`
                                                    : match.unitType ?? "Unknown"}
                                            </div>
                                            <div
                                                style={{
                                                    marginTop: "0.35rem",
                                                    fontSize: "0.85rem",
                                                    color: "#9aa2b5",
                                                }}
                                            >
                                                Path:{" "}
                                                {formatPropertyPath(
                                                    match.propertyPath
                                                ) || "(root)"}
                                            </div>
                                        </div>
                                        <span
                                            style={{
                                                ...styles.statusBadge,
                                                ...badgeStyle,
                                            }}
                                        >
                                            {match.status}
                                        </span>
                                    </div>
                                    <div style={styles.valueBox}>
                                        {match.currentValue}
                                    </div>
                                    <div style={styles.matchFooter}>
                                        {match.status === "pending" ? (
                                            <button
                                                type="button"
                                                style={{
                                                    ...styles.replaceButton,
                                                    ...(replaceDisabled
                                                        ? styles.replaceButtonDisabled
                                                        : {}),
                                                }}
                                                disabled={replaceDisabled}
                                                onClick={() =>
                                                    void handleReplaceOne(
                                                        match.id
                                                    )
                                                }
                                            >
                                                Replace
                                            </button>
                                        ) : null}
                                        {match.status === "error" &&
                                        match.error ? (
                                            <span style={styles.errorText}>
                                                {match.error}
                                            </span>
                                        ) : null}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                ) : null}
            </div>
        </div>
    );
}

class TabComponent {
    constructor() {
        this.root = null;
    }

    ensureRoot() {
        if (!this.root) {
            const host = document.getElementById("root");
            this.root = createRoot(host);
        }
    }

    async loaded(componentContext) {
        if (typeof window !== "undefined") {
            window.componentContext = componentContext;
        }
        this.ensureRoot();
        this.root.render(
            <StrictMode>
                <App />
            </StrictMode>
        );
    }

    async unloaded() {
        if (this.root) {
            this.root.unmount();
            this.root = null;
        }
    }
}

export const component = new TabComponent();











