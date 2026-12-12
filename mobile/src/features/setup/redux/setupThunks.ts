import { createAsyncThunk } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import { tokenStore } from '../../../api/tokenStore';
import * as authService from '../../auth/api/authService';
import { DEVICE_LABEL } from '../../auth/redux/authThunks';
import type { Session } from '../../auth/types';
import * as setupService from '../api/setupService';
import type { SetupTenant } from '../api/setupService';

/**
 * Make the business, then open it: the server's create answers with a token
 * scoped to the new shop only as a cookie for the web, so the app asks for a
 * pair the way it does when switching (PLT-04 FR-2). Online only, like the
 * web: a business that exists only on the phone has nothing to write against.
 */
export const startBusiness = createAsyncThunk<
  { session: Session; tenant: SetupTenant },
  { name: string; businessType: string; stateCode: string; locale: string; key: string; city: string; phone: string; app?: 'library' | 'lending'; sellsWholesale?: boolean; features?: Readonly<Record<string, boolean>> },
  { rejectValue: ApiError }
>('setup/startBusiness', async (input, { rejectWithValue }) => {
  try {
    const made = await setupService.createBusiness(input, input.key);
    const { session, tokens } = await authService.switchTenant({ tenantId: made.id, deviceLabel: DEVICE_LABEL });
    await tokenStore.save(tokens);
    const tenant = await setupService.updateBusiness({ address: { city: input.city }, phone: input.phone, onboarding_step: 2 });
    return { session, tenant };
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

/** Step 2 again, for a business that already exists: an edit, never a second shop. */
export const editBusiness = createAsyncThunk<
  SetupTenant,
  { name: string; businessType: string; stateCode: string; city: string; phone: string },
  { rejectValue: ApiError }
>('setup/editBusiness', async (input, { rejectWithValue }) => {
  try {
    return await setupService.updateBusiness({
      name: input.name,
      business_type: input.businessType,
      state_code: input.stateCode,
      address: { city: input.city },
      phone: input.phone,
    });
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

/**
 * Step 3, then finish: the GST answer, then `onboarding_step: 4`, which
 * applies the kind's preset on the server. The session is read again so the
 * hub and Home see a finished business.
 */
export const finishSetup = createAsyncThunk<
  Session,
  { gst: boolean; gstin: string; stateCode: string; locale: string },
  { rejectValue: ApiError }
>('setup/finish', async (input, { rejectWithValue }) => {
  try {
    await setupService.updateBusiness({
      gst_type: input.gst ? 'regular' : 'unregistered',
      gstin: input.gst ? input.gstin : null,
      ...(input.gst ? { state_code: input.stateCode } : {}),
      onboarding_step: 3,
    });
    await setupService.updateBusiness({ locale: input.locale, onboarding_step: 4 });
    return await authService.getSession();
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});
