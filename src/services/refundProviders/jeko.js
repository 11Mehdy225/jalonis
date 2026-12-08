// Intentionally inactive until Jèko supplies its official refund contract.
// The rest of Kavelyo depends only on this small adapter surface.
export const jekoRefundCapabilities={
  configured:false,
  supportsFullRefunds:null,
  supportsPartialRefunds:null,
  supportsStatusLookup:null,
  supportsSignedWebhooks:null,
}

const unavailable=()=>{throw new Error('Le connecteur de remboursement Jèko n’est pas configuré.')}

export const jekoRefundProvider={
  createRefund:unavailable,
  getRefundStatus:unavailable,
  verifyWebhook:unavailable,
  reconcileRefund:unavailable,
}
