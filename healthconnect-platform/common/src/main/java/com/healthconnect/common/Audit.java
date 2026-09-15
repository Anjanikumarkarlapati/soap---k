package com.healthconnect.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

/** Audit trail for sensitive reads/writes. Log identifiers only, never record contents. */
public final class Audit {

    private static final Logger LOG = LoggerFactory.getLogger("AUDIT");

    private Audit() {
    }

    // ponytail: audit events go to a dedicated log stream; ship to a central store (or an audit_events table) in production
    public static void record(AuthUser actor, String action, String entityType, String entityId) {
        LOG.info("actor={} role={} action={} entity={} id={} cid={}",
                actor.id(), actor.role(), action, entityType, entityId, MDC.get(CorrelationIdFilter.MDC_KEY));
    }
}
