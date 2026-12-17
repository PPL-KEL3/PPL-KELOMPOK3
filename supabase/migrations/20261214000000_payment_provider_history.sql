
-- =====================================================
-- PBI-23: PROVIDER TRANSACTION HISTORY ACCESS
-- =====================================================

DROP POLICY IF EXISTS
  "payments_select_provider_booking"
ON public.payments;

CREATE POLICY "payments_select_provider_booking"
ON public.payments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.bookings
    WHERE bookings.id = payments.booking_id
      AND bookings.provider_id = auth.uid()
  )
);

GRANT SELECT ON public.payments TO authenticated;
